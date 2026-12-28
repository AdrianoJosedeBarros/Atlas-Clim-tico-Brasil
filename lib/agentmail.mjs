// Adaptador AgentMail (Geo Clima): caixa de entrada, envio, resposta e recebimento.
// Seguro para importar: nada acontece ao importar o modulo; a chave so e lida na
// fabrica "live" (AGENTMAIL_API_KEY no processo). Nunca use este modulo no navegador.
import { AgentMailClient } from 'agentmail';

export const INBOUND_EVENT_TYPE = 'message.received';

export class AgentMailConfigError extends Error {}
export class ApprovalRequiredError extends Error {}
export class InboxNotReadyError extends Error {}

// Fabrica "live": unico ponto que le a chave do ambiente e cria o AgentMailClient.
export function createAgentMailLive({ env = process.env } = {}) {
  const apiKey = env?.AGENTMAIL_API_KEY;
  if (typeof apiKey !== 'string' || !apiKey.trim()) {
    throw new AgentMailConfigError('AGENTMAIL_API_KEY nao esta definida no ambiente do servidor.');
  }
  return createAgentMailAdapter({ client: new AgentMailClient({ apiKey: apiKey.trim() }) });
}

/**
 * Cria o adaptador com client injetavel (o SDK real ou um falso nos testes).
 * - ensureInbox: cria a caixa uma unica vez e reutiliza o ID nas chamadas seguintes.
 * - sendMessage / replyToMessage: exigem aprovacao humana explicita (approved: true).
 * - startInbound: escuta message.received pelo WebSocket autenticado do SDK.
 * - handleInboundEvent: aceita apenas eventos desta caixa, sem duplicados e sem auto-envio;
 *   guarda o texto do remetente como nao confiavel e nao responde sozinho.
 */
export function createAgentMailAdapter({ client, maxTextLength = 4000 } = {}) {
  if (!client) throw new AgentMailConfigError('client e obrigatorio.');

  let inbox = null;
  let inboxPromise = null;
  let socket = null;
  let pendingSeq = 0;
  const seenEvents = new Set();
  const pendingReplies = [];

  async function ensureInbox({ username, displayName } = {}) {
    if (inbox) return { ...inbox, created: false };
    if (!inboxPromise) {
      const request = {};
      if (username) request.username = username;
      if (displayName) request.displayName = displayName;
      const payload = Object.keys(request).length ? request : undefined;
      inboxPromise = Promise.resolve(client.inboxes.create(payload))
        .then((created) => {
          if (!created?.inboxId) throw new Error('AgentMail nao retornou inboxId.');
          inbox = { inboxId: created.inboxId, email: created.email ?? null };
          return { ...inbox, created: true };
        })
        .finally(() => { inboxPromise = null; });
    }
    return inboxPromise;
  }

  function getInbox() {
    if (!inbox) throw new InboxNotReadyError('Chame ensureInbox() antes.');
    return inbox;
  }

  function requireApproval(approved) {
    if (approved !== true) {
      throw new ApprovalRequiredError('Envio exige aprovacao humana explicita (approved: true).');
    }
  }

  async function sendMessage({ to, subject, text, approved = false }) {
    const current = getInbox();
    requireApproval(approved);
    if (!to || !text) throw new Error('sendMessage exige "to" e "text".');
    const response = await client.inboxes.messages.send(current.inboxId, { to, subject, text });
    return { inboxId: current.inboxId, messageId: response.messageId, threadId: response.threadId };
  }

  async function replyToMessage({ messageId, text, approved = false }) {
    const current = getInbox();
    requireApproval(approved);
    if (!messageId || !text) throw new Error('replyToMessage exige "messageId" e "text".');
    const response = await client.inboxes.messages.reply(current.inboxId, messageId, { text });
    return { inboxId: current.inboxId, messageId: response.messageId, threadId: response.threadId };
  }

  function normalizeAddress(value) {
    const text = String(value ?? '');
    const match = text.match(/<([^<>]+)>/);
    return (match ? match[1] : text).trim().toLowerCase();
  }

  // Verifica o envelope antes de ler o conteudo da mensagem.
  function handleInboundEvent(event) {
    if (!event || typeof event !== 'object' || event.type !== 'event') {
      return { status: 'ignored', reason: 'untrusted' };
    }
    if (typeof event.eventId !== 'string' || !event.eventId) {
      return { status: 'ignored', reason: 'untrusted' };
    }
    if (event.eventType !== INBOUND_EVENT_TYPE) {
      return { status: 'ignored', reason: 'unsupported_event' };
    }
    const message = event.message;
    if (!message || typeof message !== 'object') {
      return { status: 'ignored', reason: 'untrusted' };
    }
    if (!inbox) return { status: 'ignored', reason: 'no_inbox' };
    if (message.inboxId !== inbox.inboxId) return { status: 'ignored', reason: 'wrong_inbox' };
    if (seenEvents.has(event.eventId)) return { status: 'ignored', reason: 'duplicate' };
    seenEvents.add(event.eventId);

    const from = normalizeAddress(message.from);
    if (inbox.email && from && from === normalizeAddress(inbox.email)) {
      return { status: 'ignored', reason: 'self_mail' };
    }

    const text = typeof message.text === 'string' ? message.text.slice(0, maxTextLength) : '';
    const pending = {
      id: `pending_${++pendingSeq}`,
      eventId: event.eventId,
      inboxId: inbox.inboxId,
      messageId: message.messageId,
      threadId: message.threadId,
      from: typeof message.from === 'string' ? message.from : null,
      subject: typeof message.subject === 'string' ? message.subject : null,
      // Texto do remetente: tratado como dado nao confiavel, nunca executado.
      text,
      trust: 'untrusted',
      status: 'pending_approval',
    };
    pendingReplies.push(pending);
    return { status: 'pending_approval', pending: { ...pending } };
  }

  function listPendingReplies() {
    return pendingReplies.map((item) => ({ ...item }));
  }

  // WebSocket autenticado do SDK (a conexao leva a API key; nao ha rota publica).
  async function startInbound({ onEvent } = {}) {
    const current = getInbox();
    if (socket) return socket;
    socket = await client.websockets.connect();
    socket.on('message', (event) => {
      const result = handleInboundEvent(event);
      if (typeof onEvent === 'function') onEvent(result);
    });
    await socket.waitForOpen();
    socket.sendSubscribe({
      type: 'subscribe',
      eventTypes: [INBOUND_EVENT_TYPE],
      inboxIds: [current.inboxId],
    });
    return socket;
  }

  function stopInbound() {
    if (!socket) return;
    socket.close();
    socket = null;
  }

  return {
    ensureInbox,
    sendMessage,
    replyToMessage,
    handleInboundEvent,
    listPendingReplies,
    startInbound,
    stopInbound,
  };
}
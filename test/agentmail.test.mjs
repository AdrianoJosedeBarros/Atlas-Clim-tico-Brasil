// Testes offline do adaptador AgentMail: sem rede, sem chave real, SDK falso injetado.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ApprovalRequiredError,
  AgentMailConfigError,
  createAgentMailAdapter,
  createAgentMailLive,
} from '../lib/agentmail.mjs';

function createFakeAgentMail() {
  const calls = { create: [], send: [], reply: [], subscribe: [] };
  const socket = {
    handlers: {},
    closed: false,
    on(event, callback) { this.handlers[event] = callback; },
    async waitForOpen() {},
    sendSubscribe(message) { calls.subscribe.push(message); },
    close() { this.closed = true; },
    emit(event) { this.handlers.message?.(event); },
  };
  const client = {
    inboxes: {
      create: async (request) => {
        calls.create.push(request);
        return { inboxId: 'ibx_1', email: 'agente@agentmail.to' };
      },
      messages: {
        send: async (inboxId, request) => {
          calls.send.push({ inboxId, request });
          return { messageId: 'msg_out_1', threadId: 'thr_out_1' };
        },
        reply: async (inboxId, messageId, request) => {
          calls.reply.push({ inboxId, messageId, request });
          return { messageId: 'msg_reply_1', threadId: 'thr_in_1' };
        },
      },
    },
    websockets: {
      connect: async () => socket,
    },
  };
  return { client, calls, socket };
}

function inboundEvent({
  eventId = 'evt_1',
  inboxId = 'ibx_1',
  messageId = 'msg_in_1',
  threadId = 'thr_in_1',
  from = 'pessoa@exemplo.com',
  subject = 'Duvida',
  text = 'Qual o analogo de Recife?',
} = {}) {
  return {
    type: 'event',
    eventType: 'message.received',
    eventId,
    message: { inboxId, threadId, messageId, from, to: 'agente@agentmail.to', subject, text },
  };
}

test('fabrica live exige AGENTMAIL_API_KEY no ambiente e nao age ao importar', () => {
  assert.throws(() => createAgentMailLive({ env: {} }), AgentMailConfigError);
  assert.throws(() => createAgentMailLive({ env: { AGENTMAIL_API_KEY: '   ' } }), AgentMailConfigError);
  const live = createAgentMailLive({ env: { AGENTMAIL_API_KEY: 'chave-falsa-de-teste' } });
  assert.equal(typeof live.ensureInbox, 'function');
  assert.equal(typeof live.sendMessage, 'function');
});

test('ensureInbox cria a caixa uma vez e reutiliza o ID', async () => {
  const { client, calls } = createFakeAgentMail();
  const adapter = createAgentMailAdapter({ client });
  const first = await adapter.ensureInbox({ username: 'geoclima', displayName: 'Geo Clima' });
  const second = await adapter.ensureInbox({ username: 'geoclima', displayName: 'Geo Clima' });
  assert.deepEqual(first, { inboxId: 'ibx_1', email: 'agente@agentmail.to', created: true });
  assert.deepEqual(second, { inboxId: 'ibx_1', email: 'agente@agentmail.to', created: false });
  assert.equal(calls.create.length, 1);
  assert.deepEqual(calls.create[0], { username: 'geoclima', displayName: 'Geo Clima' });
});

test('envio aprovado roteia pela caixa e devolve threadId', async () => {
  const { client, calls } = createFakeAgentMail();
  const adapter = createAgentMailAdapter({ client });
  await adapter.ensureInbox();
  const sent = await adapter.sendMessage({
    to: 'destino@exemplo.com',
    subject: 'Resumo climatico',
    text: 'Texto aprovado.',
    approved: true,
  });
  assert.deepEqual(sent, { inboxId: 'ibx_1', messageId: 'msg_out_1', threadId: 'thr_out_1' });
  assert.equal(calls.send.length, 1);
  assert.deepEqual(calls.send[0], {
    inboxId: 'ibx_1',
    request: { to: 'destino@exemplo.com', subject: 'Resumo climatico', text: 'Texto aprovado.' },
  });
  assert.equal(calls.reply.length, 0);
});

test('evento recebido duplicado gera um unico pendente e nenhum envio', async () => {
  const { client, calls } = createFakeAgentMail();
  const adapter = createAgentMailAdapter({ client });
  await adapter.ensureInbox();
  const event = inboundEvent();
  const first = adapter.handleInboundEvent(event);
  const second = adapter.handleInboundEvent(event);
  assert.equal(first.status, 'pending_approval');
  assert.equal(first.pending.messageId, 'msg_in_1');
  assert.equal(first.pending.threadId, 'thr_in_1');
  assert.equal(first.pending.trust, 'untrusted');
  assert.deepEqual(second, { status: 'ignored', reason: 'duplicate' });
  assert.equal(adapter.listPendingReplies().length, 1);
  assert.equal(calls.send.length, 0);
  assert.equal(calls.reply.length, 0);
});

test('resposta aprovada roteia caixa, messageId e threadId do evento', async () => {
  const { client, calls } = createFakeAgentMail();
  const adapter = createAgentMailAdapter({ client });
  await adapter.ensureInbox();
  const { pending } = adapter.handleInboundEvent(inboundEvent({ messageId: 'msg_in_7', threadId: 'thr_in_7' }));
  const replied = await adapter.replyToMessage({
    messageId: pending.messageId,
    text: 'Resposta revisada por uma pessoa.',
    approved: true,
  });
  assert.deepEqual(replied, { inboxId: 'ibx_1', messageId: 'msg_reply_1', threadId: 'thr_in_1' });
  assert.equal(calls.reply.length, 1);
  assert.deepEqual(calls.reply[0], {
    inboxId: 'ibx_1',
    messageId: 'msg_in_7',
    request: { text: 'Resposta revisada por uma pessoa.' },
  });
  assert.equal(calls.send.length, 0);
});

test('evento de outra caixa e auto-envio sao ignorados sem pendencia', async () => {
  const { client, calls } = createFakeAgentMail();
  const adapter = createAgentMailAdapter({ client });
  await adapter.ensureInbox();
  const wrongInbox = adapter.handleInboundEvent(inboundEvent({ eventId: 'evt_other', inboxId: 'ibx_outra' }));
  const selfMail = adapter.handleInboundEvent(
    inboundEvent({ eventId: 'evt_self', from: 'Geo Clima <AGENTE@agentmail.to>' }),
  );
  assert.deepEqual(wrongInbox, { status: 'ignored', reason: 'wrong_inbox' });
  assert.deepEqual(selfMail, { status: 'ignored', reason: 'self_mail' });
  assert.equal(adapter.listPendingReplies().length, 0);
  assert.equal(calls.send.length, 0);
  assert.equal(calls.reply.length, 0);
});

test('sem aprovacao humana nao ha envio nem resposta', async () => {
  const { client, calls } = createFakeAgentMail();
  const adapter = createAgentMailAdapter({ client });
  await adapter.ensureInbox();
  await assert.rejects(
    () => adapter.sendMessage({ to: 'destino@exemplo.com', subject: 'Oi', text: 'Sem aprovacao.' }),
    ApprovalRequiredError,
  );
  await assert.rejects(
    () => adapter.sendMessage({ to: 'destino@exemplo.com', subject: 'Oi', text: 'Negado.', approved: false }),
    ApprovalRequiredError,
  );
  await assert.rejects(
    () => adapter.replyToMessage({ messageId: 'msg_in_1', text: 'Sem aprovacao.' }),
    ApprovalRequiredError,
  );
  assert.equal(calls.send.length, 0);
  assert.equal(calls.reply.length, 0);
  adapter.handleInboundEvent(inboundEvent());
  const [pending] = adapter.listPendingReplies();
  assert.equal(pending.status, 'pending_approval');
  assert.equal(calls.reply.length, 0);
});

test('evento nao confiavel e rejeitado antes de ler o conteudo', async () => {
  const { client, calls } = createFakeAgentMail();
  const adapter = createAgentMailAdapter({ client });
  await adapter.ensureInbox();
  const conteudoProibido = {
    get text() { throw new Error('conteudo lido antes da validacao'); },
    inboxId: 'ibx_1',
    messageId: 'msg_x',
    threadId: 'thr_x',
    from: 'pessoa@exemplo.com',
  };
  const results = [
    adapter.handleInboundEvent(null),
    adapter.handleInboundEvent({ type: 'event', eventType: 'message.received', eventId: 123, message: conteudoProibido }),
    adapter.handleInboundEvent({ type: 'event', eventType: 'message.sent', eventId: 'evt_9', message: conteudoProibido }),
    adapter.handleInboundEvent({
      type: 'event',
      eventType: 'message.received',
      eventId: 'evt_10',
      message: {
        inboxId: 'ibx_outra',
        messageId: 'msg_x',
        threadId: 'thr_x',
        from: 'pessoa@exemplo.com',
        get text() { throw new Error('conteudo lido antes da validacao'); },
      },
    }),
  ];
  assert.deepEqual(results[0], { status: 'ignored', reason: 'untrusted' });
  assert.deepEqual(results[1], { status: 'ignored', reason: 'untrusted' });
  assert.deepEqual(results[2], { status: 'ignored', reason: 'unsupported_event' });
  assert.deepEqual(results[3], { status: 'ignored', reason: 'wrong_inbox' });
  assert.equal(adapter.listPendingReplies().length, 0);
  assert.equal(calls.send.length, 0);
  assert.equal(calls.reply.length, 0);
});

test('startInbound assina message.received no WebSocket autenticado do SDK', async () => {
  const { client, calls, socket } = createFakeAgentMail();
  const adapter = createAgentMailAdapter({ client });
  await adapter.ensureInbox();
  const seen = [];
  await adapter.startInbound({ onEvent: (result) => seen.push(result) });
  assert.deepEqual(calls.subscribe, [{ type: 'subscribe', eventTypes: ['message.received'], inboxIds: ['ibx_1'] }]);
  socket.emit(inboundEvent());
  socket.emit(inboundEvent());
  assert.equal(seen.length, 2);
  assert.equal(seen[0].status, 'pending_approval');
  assert.equal(seen[1].reason, 'duplicate');
  assert.equal(adapter.listPendingReplies().length, 1);
  assert.equal(calls.send.length, 0);
  adapter.stopInbound();
  assert.equal(socket.closed, true);
});
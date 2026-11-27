// 장애 주입이 가능한 가짜 나이스페이 API 서버입니다(로컬 점검 전용).
// - /v1/payments/{tid}            POST 승인 / GET 조회
// - /v1/payments/find/{orderId}   GET 조회
// - /v1/payments/{tid}/cancel     POST 취소(부분취소 orderId 중복 시 2156)
// - /test/auth                    POST {tid, orderId, amount, method} 결제창 인증 흉내(거래 등록)
// - /test/deposit/{tid}           POST 가상계좌 입금 처리
// - /test/control                 POST 장애 설정 {approveDelayMs, approveDropResponse, cancelDelayMs,
//                                 lookupDown, cancelUnknown, approveFail}
// - /test/stats                   GET 호출 횟수
const http = require('http');

const PORT = Number(process.env.MOCK_PORT || 4556);
const txs = new Map();
const cancelRequestIds = new Set();
let control = {};
const stats = { approveCalls: 0, approveSuccess: 0, cancelCalls: 0, cancelSuccess: 0, lookups: 0 };

const now = () => new Date().toISOString().replace('Z', '+0000');
const send = (res, status, body) => {
  if (res.destroyed) return;
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};
const view = (tx, extra = {}) => ({
  resultCode: '0000',
  resultMsg: '정상 처리되었습니다.',
  tid: tx.tid,
  orderId: tx.orderId,
  ediDate: now(),
  status: tx.status,
  paidAt: tx.paidAt || '0',
  cancelledAt: tx.cancels.length ? tx.cancels[tx.cancels.length - 1].cancelledAt : '0',
  payMethod: tx.method,
  amount: tx.amount,
  balanceAmt: tx.amount - tx.cancels.reduce((sum, c) => sum + c.amount, 0),
  vbank: tx.vbank || null,
  cancels: tx.cancels.length ? tx.cancels : null,
  ...extra,
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const readBody = (req) =>
  new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const body = await readBody(req);
    const parts = url.pathname.split('/').filter(Boolean);

    if (url.pathname === '/test/control') {
      control = body;
      return send(res, 200, { ok: true, control });
    }
    if (url.pathname === '/test/stats') return send(res, 200, stats);
    if (url.pathname === '/test/reset-stats') {
      Object.keys(stats).forEach((k) => (stats[k] = 0));
      return send(res, 200, stats);
    }
    if (url.pathname === '/test/auth') {
      txs.set(body.tid, {
        tid: body.tid,
        orderId: body.orderId,
        amount: Number(body.amount),
        method: body.method || 'card',
        status: 'ready',
        approved: false,
        cancels: [],
      });
      return send(res, 200, { ok: true });
    }
    if (parts[0] === 'test' && parts[1] === 'deposit') {
      const tx = txs.get(parts[2]);
      if (!tx) return send(res, 404, {});
      tx.status = 'paid';
      tx.paidAt = now();
      return send(res, 200, view(tx));
    }

    if (parts[0] !== 'v1' || parts[1] !== 'payments') return send(res, 404, {});

    // 조회
    if (req.method === 'GET') {
      stats.lookups += 1;
      if (control.lookupDown) return send(res, 503, {});
      const tx =
        parts[2] === 'find' ? [...txs.values()].find((t) => t.orderId === parts[3]) : txs.get(parts[2]);
      if (!tx) return send(res, 200, { resultCode: 'U107', resultMsg: '거래내역이 존재 하지 않습니다.' });
      return send(res, 200, view(tx));
    }

    // 취소
    if (parts[3] === 'cancel') {
      stats.cancelCalls += 1;
      const tx = txs.get(parts[2]);
      if (!tx) return send(res, 200, { resultCode: '2012', resultMsg: '취소 해당거래 없음' });
      if (control.cancelReject) return send(res, 200, { resultCode: '2003', resultMsg: '취소 실패' });
      if (cancelRequestIds.has(body.orderId)) {
        return send(res, 200, { resultCode: '2156', resultMsg: '중복등록된거래요청' });
      }
      const balance = tx.amount - tx.cancels.reduce((s, c) => s + c.amount, 0);
      if (balance <= 0) return send(res, 200, { resultCode: '2013', resultMsg: '취소 완료 거래' });
      const amount = body.cancelAmt ? Number(body.cancelAmt) : balance;
      if (amount > balance) return send(res, 200, { resultCode: '2011', resultMsg: '취소 금액 불일치' });
      if (tx.method === 'vbank' && tx.status === 'paid' && !body.refundAccount) {
        return send(res, 200, { resultCode: '2003', resultMsg: '환불계좌 필요' });
      }
      cancelRequestIds.add(body.orderId);
      const cancelTid = `${tx.tid}-C${tx.cancels.length + 1}`;
      tx.cancels.push({ tid: cancelTid, amount, cancelledAt: now(), reason: body.reason || '' });
      const left = balance - amount;
      tx.status = left <= 0 ? 'cancelled' : 'partialCancelled';
      stats.cancelSuccess += 1;
      if (control.cancelDelayMs) await sleep(control.cancelDelayMs);
      if (control.cancelUnknown) return send(res, 502, {});
      return send(res, 200, view(tx, { resultCode: '2001', resultMsg: '취소 성공', cancelledTid: cancelTid }));
    }

    // 승인
    stats.approveCalls += 1;
    const tx = txs.get(parts[2]);
    if (!tx) return send(res, 200, { resultCode: 'A110', resultMsg: '인증 거래 없음' });
    if (control.approveFail) return send(res, 200, { resultCode: '3011', resultMsg: '카드번호 오류' });
    if (tx.approved) return send(res, 200, { resultCode: 'A245', resultMsg: '이미 승인된 거래' });
    if (Number(body.amount) !== tx.amount) return send(res, 200, { resultCode: 'A041', resultMsg: '결제금액 오류' });
    tx.approved = true;
    stats.approveSuccess += 1;
    if (tx.method === 'vbank') {
      const due = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().replace('Z', '+0000');
      tx.vbank = { vbankCode: '004', vbankName: '국민은행', vbankNumber: `MOCK${tx.tid.slice(-6)}`, vbankExpDate: due, vbankHolder: 'Gumato' };
    } else {
      tx.status = 'paid';
      tx.paidAt = now();
    }
    if (control.approveDelayMs) await sleep(control.approveDelayMs);
    if (control.approveDropResponse) {
      req.socket.destroy();
      return;
    }
    return send(res, 200, view(tx));
  })
  .listen(PORT, () => console.log(`mock nicepay on ${PORT}`));

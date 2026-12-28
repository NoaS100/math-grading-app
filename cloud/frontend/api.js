// The frontend's only way to the backend: the API in cloud/api/openapi.yaml.
const BASE = '/api/v1';
let token = '';
try { token = sessionStorage.getItem('bodeket.token') || ''; } catch {}

let byCookie = false;                              // signed in by the cookie only ("להישאר מחוברת"): no token in this tab
export const auth = {
  get: () => token || (byCookie ? 'cookie' : ''),
  cookie(v) { byCookie = !!v; },
  set(t) { token = t; try { sessionStorage.setItem('bodeket.token', t); } catch {} },
  clear() { token = ''; byCookie = false; try { sessionStorage.removeItem('bodeket.token'); } catch {} },
};
export class ApiError extends Error { constructor(status, e) { super(e?.message || String(status)); this.status = status; this.code = e?.code; this.version = e?.version; } }

async function call(method, path, body, { version, raw } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  if (version != null) headers['If-Match'] = `"${version}"`;
  let payload;
  if (body instanceof Blob) { payload = body; headers['Content-Type'] = body.type || 'application/octet-stream'; }
  else if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
  const r = await fetch(BASE + path, { method, headers, body: payload });
  if (!r.ok) { let e = null; try { e = (await r.json()).error; } catch {} throw new ApiError(r.status, e); }
  return raw ? r.blob() : r.json();
}
const get = (p, o) => call('GET', p, undefined, o), post = (p, b, o) => call('POST', p, b ?? {}, o), put = (p, b, o) => call('PUT', p, b, o);
const e = encodeURIComponent;

export const api = {
  me: () => get('/me'),
  exams: () => get('/exams'),
  exam: id => get(`/exams/${e(id)}`),
  delExam: id => call('DELETE', `/exams/${e(id)}`),
  grading: (id, sid, b, version) => call('PATCH', `/exams/${e(id)}/papers/${e(sid)}/grading`, b, { version }),
  newExam: b => post('/exams', b),
  putRubric: (id, text, name) => put(`/exams/${e(id)}/rubric`, { text, name }),
  understand: id => post(`/exams/${e(id)}/understanding`),
  confirm: (id, b) => post(`/exams/${e(id)}/confirm`, b),
  patchExam: (id, b) => call('PATCH', `/exams/${e(id)}`, b),
  rubric: id => get(`/exams/${e(id)}/rubric`),
  rubricPage: (id, blob, first, name) => post(`/exams/${e(id)}/rubric/pages?first=${first ? 1 : ''}&name=${e(name || '')}`, blob),
  papers: id => get(`/exams/${e(id)}/papers`),
  paper: (id, sid) => get(`/exams/${e(id)}/papers/${e(sid)}`),
  newPaper: (id, name, pid) => post(`/exams/${e(id)}/papers`, { name, pid }),
  delPaper: (id, sid) => call('DELETE', `/exams/${e(id)}/papers/${e(sid)}`),
  renamePaper: (id, sid, name, version) => call('PATCH', `/exams/${e(id)}/papers/${e(sid)}`, { name }, { version }),
  undo: (id, sid, version) => call('POST', `/exams/${e(id)}/papers/${e(sid)}/undo`, {}, { version }),
  unclearOk: (id, sid, q, b, version) => call('POST', `/exams/${e(id)}/papers/${e(sid)}/questions/${q}/unclear`, b, { version }),
  people: () => get('/people'),
  roster: () => get('/people/summary'),
  groups: () => get('/groups'),                                                   // study groups (groups.js)
  group: gid => get(`/groups/${e(gid)}`),
  newGroup: b => post('/groups', b),
  patchGroup: (gid, b) => call('PATCH', `/groups/${e(gid)}`, b),
  delGroup: gid => call('DELETE', `/groups/${e(gid)}`),
  groupExam: (gid, eid) => post(`/groups/${e(gid)}/exams`, { eid }),
  ungroupExam: (gid, eid) => call('DELETE', `/groups/${e(gid)}/exams/${e(eid)}`),
  person: pid => get(`/people/${e(pid)}`),
  patchPerson: (pid, b) => call('PATCH', `/people/${e(pid)}`, b),
  mergePerson: (pid, into) => post(`/people/${e(pid)}/merge`, { into }),
  addPeople: (names, units) => post('/people', { names, units }),
  newPerson: b => post('/people', b),
  match: (id, files) => post(`/exams/${e(id)}/papers/match`, { files }),
  addPage: (id, sid, blob) => post(`/exams/${e(id)}/papers/${e(sid)}/pages`, blob),
  page: (id, sid, n) => get(`/exams/${e(id)}/papers/${e(sid)}/pages/${n}`, { raw: true }),
  decide: (id, sid, q, i, chosen, version) => post(`/exams/${e(id)}/papers/${e(sid)}/questions/${q}/decisions/${i}`, { chosen }, { version }),
  decideScore: (id, sid, q, i, score, version) => post(`/exams/${e(id)}/papers/${e(sid)}/questions/${q}/decisions/${i}`, { score }, { version }),
  open: (id, sid) => post(`/exams/${e(id)}/papers/${e(sid)}/open`),
  revert: (id, sid, key) => post(`/exams/${e(id)}/papers/${e(sid)}/updates/${e(key)}/revert`),
  corrections: id => get(`/exams/${e(id)}/corrections`),
  correct: (id, b) => post(`/exams/${e(id)}/corrections`, b),
  stale: id => get(`/exams/${e(id)}/stale`),
  refreshAll: id => post(`/exams/${e(id)}/corrections/refresh-all`),
  proposals: id => get(`/exams/${e(id)}/proposals`),
  accept: (id, pid) => post(`/exams/${e(id)}/proposals/${e(pid)}/accept`),
  reject: (id, pid) => post(`/exams/${e(id)}/proposals/${e(pid)}/reject`),
  acceptAll: (id, cid) => post(`/exams/${e(id)}/proposals/accept-all`, cid ? { cid } : {}),
  survey: (id, questions) => post(`/exams/${e(id)}/survey`, questions ? { questions } : {}),
  surveyState: (id, q) => get(`/exams/${e(id)}/survey${q != null ? `?q=${q}` : ''}`),
  answerItem: (id, iid, b) => post(`/exams/${e(id)}/survey/items/${e(iid)}/answer`, b),
  example: (id, iid, n) => get(`/exams/${e(id)}/survey/items/${e(iid)}/examples/${n}`),
  questions: id => get(`/exams/${e(id)}/questions`),
  startQ: (id, q) => post(`/exams/${e(id)}/questions/${q}/start`),
  answers: (id, q) => get(`/exams/${e(id)}/questions/${q}/answers`),
  flow: (id, q) => get(`/exams/${e(id)}/questions/${q}/flow`),
  flowDecide: (id, q, item, b) => post(`/exams/${e(id)}/questions/${q}/flow/${e(item)}/decide`, b),
  patchMark: (id, sid, q, k, b, version) => call('PATCH', `/exams/${e(id)}/papers/${e(sid)}/questions/${q}/marks/${k}`, b, { version }),
  feedback: (id, sid, q, b) => post(`/exams/${e(id)}/papers/${e(sid)}/questions/${q}/feedback`, b),
  report: b => post('/reports', b),
  rotatePage: (id, sid, n, by) => post(`/exams/${e(id)}/papers/${e(sid)}/pages/${n}/rotate`, { by }),
  orderPages: (id, sid, order) => post(`/exams/${e(id)}/papers/${e(sid)}/pages/order`, { order }),
  movePage: (id, sid, n, to) => post(`/exams/${e(id)}/papers/${e(sid)}/pages/${n}/move`, { to }),
  reading: (id, sid, n) => get(`/exams/${e(id)}/papers/${e(sid)}/pages/${n}/reading`),                 // "בכתב ברור" (C10): kept, or null
  read: (id, sid, n) => post(`/exams/${e(id)}/papers/${e(sid)}/pages/${n}/reading`, {}),
  chooseWord: (id, sid, n, b) => post(`/exams/${e(id)}/papers/${e(sid)}/pages/${n}/reading/choose`, b),
  recheck: (id, sid, all) => post(`/exams/${e(id)}/papers/${e(sid)}/recheck`, all ? { all: true } : {}),
  putSkip: (id, sid, skip, version) => put(`/exams/${e(id)}/papers/${e(sid)}/skip`, { skip }, { version }),
  addMark: (id, sid, q, b, version) => post(`/exams/${e(id)}/papers/${e(sid)}/questions/${q}/marks`, b, { version }),
  dropQ: (id, sid, q, why) => post(`/exams/${e(id)}/papers/${e(sid)}/questions/${q}/drop`, { why }),
  undropQ: (id, sid, q) => post(`/exams/${e(id)}/papers/${e(sid)}/questions/${q}/undrop`),
  original: (id, q) => get(`/exams/${e(id)}/questions/${q}/original`),
  qnPage: (id, n) => get(`/exams/${e(id)}/questionnaire/pages/${n}`, { raw: true }),
  qnAdd: (id, blob) => post(`/exams/${e(id)}/questionnaire/pages`, blob),
  qnLocate: id => post(`/exams/${e(id)}/questionnaire/locate`),
  students: id => get(`/exams/${e(id)}/students`),
  policy: () => get('/policy'),
  home: () => get('/home'),
  deletedExams: () => get('/exams?deleted=1'),
  restoreExam: id => post(`/exams/${e(id)}/restore`),
  signOut: () => fetch(BASE + '/session', { method: 'DELETE' }),
  signInCookie: (t, remember = false) => fetch(BASE + '/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: t, remember }) }),
  session: () => fetch(BASE + '/session').then(r => r.json()).then(x => x.me).catch(() => null),
  codes: () => get('/admin/codes'),
  report: b => post('/issues', b),
  issues: () => get('/admin/issues'),
  issueDone: (id, done) => call('PATCH', `/admin/issues/${e(id)}`, { done }),
  newCode: b => post('/admin/codes', b),
  delCode: id => call('DELETE', `/admin/codes/${e(id)}`),
  patchRule: (rid, b) => call('PATCH', `/rules/${e(rid)}`, b),
  delRule: rid => call('DELETE', `/rules/${e(rid)}`),
  acceptSuggestion: (sid, b) => post(`/policy/suggestions/${e(sid)}/accept`, b),
  dismissSuggestion: sid => post(`/policy/suggestions/${e(sid)}/dismiss`),
  draftRule: text => post('/policy/draft', { text }),
  addRuleFull: b => post('/rules', b),
  flowUndo: (id, q, item) => post(`/exams/${e(id)}/questions/${q}/flow/${e(item)}/undo`),
  openQ: (id, sid, q) => post(`/exams/${e(id)}/papers/${e(sid)}/questions/${q}/open`),
  approveQ: (id, sid, q) => post(`/exams/${e(id)}/papers/${e(sid)}/questions/${q}/approve`),
  addRule: text => post('/rules', { text, from: 'סקר כיתה' }),
  approve: (id, sid) => post(`/exams/${e(id)}/papers/${e(sid)}/approve`),
  run: (id, b) => post(`/exams/${e(id)}/runs`, b),
  job: jid => get(`/jobs/${e(jid)}`),
  jobs: id => get(`/jobs?eid=${e(id)}`),
  cancel: jid => post(`/jobs/${e(jid)}/cancel`),
  grades: id => get(`/exams/${e(id)}/grades`),
  usage: days => get(`/usage?days=${days}`),
  usageSummary: days => get(`/usage/summary?days=${days || 30}`),
  setting: k => get(`/settings/${e(k)}`),
  putSetting: (k, b) => put(`/settings/${e(k)}`, b),
  notices: () => get('/notices'),
};

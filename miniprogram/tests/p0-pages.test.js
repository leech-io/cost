const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const categories = [{id: 1, name: '餐饮', kind: 'expense', icon: '🍚', sort_order: 10, disabled: false}, {id: 2, name: '旧分类', kind: 'expense', icon: '📦', sort_order: 20, disabled: true}, {id: 3, name: '工资', kind: 'income', icon: '💰', sort_order: 10, disabled: false}];
const accounts = [{id: 1, name: '现金', type: 'cash', opening_balance_cent: 0, balance_cent: 100, disabled: false}, {id: 2, name: '旧账户', type: 'bank', opening_balance_cent: -100, balance_cent: -100, disabled: true}, {id: 3, name: '微信', type: 'wechat', opening_balance_cent: 0, balance_cent: 0, disabled: false}];
const entry = {id: 1, category_id: 2, account_id: 2, kind: 'expense', amount_cent: 1234, note: '旧账', created_by: 1, occurred_at: '2026-10-23T02:00:00Z'};
const response = {items: [entry], total: 51, page: 1, page_size: 50, summary: {income_cent: 20000, expense_cent: 1234, balance_cent: 18766}};
const statsResponse = {range: 'month', label: '2026年10月', start: '2026-10-01', end: '2026-10-31', prev_ref: '2026-09-01', next_ref: '2026-11-01', summary: {income_cent: 20000, expense_cent: 1234, balance_cent: 18766, daily_avg_expense_cent: 45}, budget: {total_cent: 30000, remaining_cent: 28766, remaining_daily_cent: 1000, daily_budget_cent: 967}, series: [], categories: []};
function load(name, handler, role = 'admin', overrides = {}, wxOverrides = {}) {
	const file = path.resolve(__dirname, '../pages', name, 'index.js');
	assert.ok(fs.existsSync(file), name + ' page must exist');
	let page; const requests = [], toasts = [], navigations = [];
	const app = {globalData: {pendingEdit: null}};
	const api = {session: () => ({user: {id: 1, role}}), me: async () => ({id: 1, role}), request: async (...args) => {
		requests.push(args); if (handler) { const result = handler(...args); if (result !== undefined) return result; }
		if (args[0] === '/api/v1/categories') return categories;
		if (args[0] === '/api/v1/accounts') return accounts;
		if (args[0] === '/api/v1/entry-authors') return [{id: 0}, {id: 1}];
		if (args[0] === '/api/v1/ledgers/me') return {id: 1, name: '我的账本', icon: '📒'};
		if (args[0].startsWith('/api/v1/entries?')) return response;
		if (args[0].startsWith('/api/v1/transfers?')) return {items: [], total: 0, page: 1, page_size: 50};
		if (args[0].startsWith('/api/v1/stats?')) return statsResponse;
		return {};
	}, ...overrides};
	vm.runInNewContext(fs.readFileSync(file, 'utf8'), {Page: p => {page = p;}, require: id => id.endsWith('/utils/api') ? api : require(path.resolve(path.dirname(file), id)), wx: {showToast: v => toasts.push(v), showModal: opts => opts.success({confirm: true}), navigateTo: o => navigations.push(o.url), navigateBack: () => navigations.push('back'), reLaunch: o => navigations.push(o.url), ...wxOverrides}, getApp: () => app, getCurrentPages: () => [{route: 'pages/ledger/index'}], setTimeout, clearTimeout}, {filename: file});
	page.data = JSON.parse(JSON.stringify(page.data)); page.setData = v => Object.assign(page.data, v);
	return {page, requests, toasts, navigations, app};
}
const flush = () => new Promise(r => setImmediate(r));
test('ledger loads month groups and renders the documented budget card', async () => {
	const {page, requests} = load('ledger');
	await page.load(); await flush();
	const q = new URL('https://example.test' + requests.find(r => r[0].startsWith('/api/v1/entries?'))[0]).searchParams;
	assert.equal(q.get('month'), page.data.month); assert.equal(q.get('page'), '1'); assert.equal(q.get('page_size'), '50');
	assert.equal(page.data.budgetSet, true); assert.equal(page.data.overspent, false);
 assert.equal(page.data.summary.expense,'12.34');assert.equal(page.data.summary.income,'200.00');assert.equal(page.data.summary.balance,'187.66');
	assert.equal(page.data.budget.remaining, '287.66'); assert.equal(page.data.budget.total, '300.00'); assert.equal(page.data.budget.daily, '10.00');
	assert.equal(page.data.budget.dailyBudget, '9.67'); assert.equal(page.data.budget.dailyBudgetShown, true);
	assert.equal(page.data.budget.ratio, 4); assert.equal(page.data.budget.barClass, ''); assert.equal(page.data.budget.dailyShown, true);
	assert.ok(page.data.budget.remainingDays >= 1 && page.data.budget.remainingDays <= 31);
	assert.equal(page.data.monthLabel, '2026年10月'); assert.equal(page.data.prevRef, '2026-09-01'); assert.equal(page.data.nextRef, '2026-11-01');
	assert.equal(page.data.groups.length, 1); assert.match(page.data.groups[0].display, /10\/23 星期五/);
	assert.equal(page.data.groups[0].total, '12.34');
});
test('ledger marks actual overspending and guides setup when the budget is unset', async () => {
	const overspent = load('ledger', url => url.startsWith('/api/v1/stats?') ? {...statsResponse, budget: {total_cent: 1000, remaining_cent: -234, remaining_daily_cent: null}} : undefined);
	await overspent.page.load(); await flush();
	assert.equal(overspent.page.data.overspent, true); assert.equal(overspent.page.data.budget.remaining, '2.34'); assert.equal(overspent.page.data.budget.total, '10.00'); assert.equal(overspent.page.data.budget.daily, '0.00');
	assert.equal(overspent.page.data.budget.ratio, 100); assert.equal(overspent.page.data.budget.barClass, 'over');
	const unset = load('ledger', url => url.startsWith('/api/v1/stats?') ? {...statsResponse, budget: {total_cent: null, remaining_cent: null, remaining_daily_cent: null}} : undefined);
	await unset.page.load(); await flush();
	assert.equal(unset.page.data.budgetSet, false);
	assert.equal(unset.page.data.overspent, false);
	assert.equal(unset.page.data.budget.remaining, '12.34'); assert.equal(unset.page.data.budget.total, '0.00'); assert.equal(unset.page.data.budget.daily, '0.00');
});
test('ledger shifts months via stats refs and opens the calendar from the month title', async () => {
	const {page, navigations} = load('ledger'); await page.load(); await flush();
	page.shiftMonth({currentTarget: {dataset: {ref: '2026-09-01'}}});
	assert.equal(page.data.month, '2026-09'); assert.equal(page.data.ref, '2026-09-01');
	page.openCalendar();
	assert.deepEqual(navigations[navigations.length - 1], '/pages/calendar/index?month=2026-09');
});
test('ledger collapses day groups and hands the entry to the keypad editor', async () => {
	const {page, navigations, app} = load('ledger'); await page.load(); await flush();
	const date = page.data.groups[0].date;
	page.toggleGroup({currentTarget: {dataset: {date}}});
	assert.equal(page.data.collapsed[date], true);
	page.toggleGroup({currentTarget: {dataset: {date}}});
	assert.equal(page.data.collapsed[date], false);
	page.edit({currentTarget: {dataset: {id: 1}}});
	assert.deepEqual(navigations, ['/pages/entry-detail/index?id=1']);
	page.add();
	assert.equal(app.globalData.pendingEdit, null);
	assert.deepEqual(navigations[navigations.length - 1], '/pages/entry/index');
});
test('ledger paginates without duplicate entries', async () => {
	const {page} = load('ledger', url => url.includes('page=2') ? {...response, page: 2, items: [{...entry, id: 2}]} : undefined);
	await page.load(); await flush();
	await page.loadMore(); await flush();
	assert.equal(page.data.groups.flatMap(g => g.items).length, 2);
	assert.equal(page.data.page, 2); assert.equal(page.data.total, 51);
});
test('ledger ignores old completed responses without clearing newer loading state', async () => {
	const pending = []; const {page} = load('ledger', url => url.startsWith('/api/v1/entries?') ? new Promise(resolve => pending.push(resolve)) : undefined);
	const first = page.load(); const second = page.load(); await Promise.resolve();
	pending[0]({...response, total: 99}); await first; assert.equal(page.data.loading, true);
	pending[1]({...response, total: 2}); await second; await flush();
	assert.equal(page.data.total, 2); assert.equal(page.data.loading, false);
});
test('failed fresh ledger queries clear the prior result', async () => {
	let broken = false; const {page} = load('ledger', url => broken && url.startsWith('/api/v1/entries?') ? Promise.reject(new Error('offline')) : undefined);
	await page.load(); await flush();
	broken = true; await page.load(); await flush();
	assert.equal(page.data.groups.length, 0); assert.equal(page.data.total, 0); assert.match(page.data.error, /offline/);
});
test('categories validate names and allow create plus historical category rename', async () => {
	const {page, requests, toasts} = load('categories'); await page.load(); page.open(); page.data.name = ' '; await page.save();
	assert.ok(toasts.length); assert.equal(requests.filter(r => r[1] === 'POST').length, 0);
	page.data.name = '宠物'; page.data.icon = '🐱'; await page.save();
	const created = requests.find(r => r[1] === 'POST'); assert.equal(created[2].name, '宠物'); assert.equal(created[2].kind, 'expense');
	page.edit({currentTarget: {dataset: {id: 2}}}); page.data.name = '旧分类改名'; await page.save();
	assert.ok(requests.some(r => r[0] === '/api/v1/categories/2' && r[1] === 'PATCH'));
});
test('accounts allow signed opening balances and transfers between different enabled accounts', async () => {
	const {page, requests} = load('accounts'); await page.load(); page.openAccount(); page.data.name = '信用卡'; page.data.opening = '-12.34'; await page.saveAccount();
	assert.equal(requests.find(r => r[1] === 'POST')[2].opening_balance_cent, -1234);
	page.openTransfer(); page.data.fromID = 1; page.data.toID = 1; page.data.amount = '5'; await page.saveTransfer();
	assert.equal(requests.filter(r => r[0] === '/api/v1/transfers').length, 0); page.data.toID = 3; await page.saveTransfer();
	const transfer = requests.find(r => r[0] === '/api/v1/transfers'); assert.equal(transfer[2].amount_cent, 500); assert.ok(transfer[2].client_request_id);
	assert.equal(transfer[2].from_account_id, 1); assert.equal(transfer[2].to_account_id, 3);
});
test('management edits do not re-enable categories or accounts using stale disabled state', async () => {
	for (const [name, open, save] of [['categories', 'open', 'save'], ['accounts', 'openAccount', 'saveAccount']]) {
		const {page, requests} = load(name); await page.load(); page[open](); page.data.name = '新名称'; await page[save]();
		assert.equal(Object.hasOwn(requests.find(r => r[1] === 'POST')[2], 'disabled'), false);
	}
});
test('disable toggles submit only the state, preserving names and balances changed elsewhere', async () => {
	for (const [name, toggle, route] of [['categories', 'toggle', '/api/v1/categories/1'], ['accounts', 'toggleAccount', '/api/v1/accounts/1']]) {
		const {page, requests} = load(name); await page.load(); page[toggle]({currentTarget: {dataset: {id: 1}}});
		await new Promise(setImmediate);
		const write = requests.find(r => r[0] === route && r[1] === 'PATCH');
		assert.deepEqual(Object.keys(write[2]), ['disabled']); assert.equal(write[2].disabled, true);
	}
});
test('management pages clear previous data when a fresh authenticated load fails', async () => {
	for (const name of ['accounts', 'categories']) {
		let fail = false; const {page} = load(name, url => fail ? Promise.reject(new Error('登录过期')) : undefined);
		await page.load(); fail = true; await page.load();
		assert.equal(page.data.user, null); assert.equal(page.data[name].length, 0);
	}
});
test('ledger opens the search page from the search bar', async () => {
	const {page, navigations} = load('ledger'); await page.load(); await flush();
	page.openSearch();
	assert.deepEqual(navigations[navigations.length - 1], '/pages/search/index');
});
test('ledger shows the ledger icon avatar and opens the calendar', async () => {
	const {page, navigations} = load('ledger'); await page.load(); await flush();
	assert.equal(page.data.ledgerIcon, '📒'); assert.equal(page.data.ledgerName, '我的账本');
	page.openCalendar();
	assert.deepEqual(navigations[navigations.length - 1], '/pages/calendar/index?month=' + page.data.month);
});
test('calendar builds a sunday-start month grid with red expense and green income', async () => {
	const {page} = load('calendar', url => url.startsWith('/api/v1/stats?') ? {...statsResponse, series: [{key: '2026-10-23', expense_cent: 1234, income_cent: 500}]} : undefined);
	await page.onLoad({month: '2026-10'}); await flush();
	assert.equal(page.data.cells.length, 35);
	assert.equal(page.data.cells[0].day, 0);
	assert.equal(page.data.cells[4].day, 1);
	assert.equal(page.data.cells[34].day, 31);
	const cell = page.data.cells[26];
	assert.equal(cell.key, '2026-10-23'); assert.equal(cell.expense, '12.34'); assert.equal(cell.income, '+5');
	assert.equal(cell.hasExpense, true); assert.equal(cell.hasIncome, true);
	assert.equal(page.data.summary.expense, '12.34'); assert.equal(page.data.summary.income, '200.00');
});
test('calendar expands the tapped day with its entries and shifts months', async () => {
	const {page, requests} = load('calendar',url=>url.startsWith('/api/v1/entries?')?{...response,total:1}:undefined);
	await page.onLoad({month: '2026-10'}); await flush();
	page.tapDay({currentTarget: {dataset: {key: '2026-10-23'}}}); await flush(); await flush();
	const url = requests.find(r => r[0].startsWith('/api/v1/entries?start_date=2026-10-23'))[0];
	const q = new URL('https://example.test' + url).searchParams;
	assert.equal(q.get('start_date'), '2026-10-23'); assert.equal(q.get('end_date'), '2026-10-23');
	assert.equal(page.data.selected, '2026-10-23');
	assert.match(page.data.selectedDisplay, /10月23日/);
	assert.equal(page.data.dayGroups.length, 1); assert.equal(page.data.dayGroups[0].items.length, 1);
	page.prevMonth(); await flush();
	assert.equal(page.data.month, '2026-09');
	page.nextMonth(); await flush();
	assert.equal(page.data.month, '2026-11');
});
test('search opens empty and only queries all time after explicit search', async () => {
	const {page, requests} = load('search');
	await page.onLoad(); await flush();
 assert.equal(requests.length, 0);
 assert.equal(page.data.searched, false);
 assert.equal(page.data.focus, true);
 await page.load();
	const url = requests.find(r => r[0].startsWith('/api/v1/entries?'))[0];
	const q = new URL('https://example.test' + url).searchParams;
	assert.equal(q.get('start_date'), '2000-01-01'); assert.equal(q.get('end_date'), '9999-12-30');
	assert.equal(q.get('page'), '1'); assert.equal(q.get('page_size'), '50'); assert.equal(q.has('month'), false);
	assert.equal(page.data.summary.total, 51);
	assert.equal(page.data.summary.expense, '12.34'); assert.equal(page.data.summary.income, '200.00');
	assert.equal(page.data.groups.length, 1);
});
test('search debounces input and switches kind chips', async () => {
	const {page, requests} = load('search');
	await page.onLoad(); await flush();
	assert.equal(page.data.chips.length, 10);
	assert.equal(page.data.chips.filter(c => c.pending).length, 7);
	page.onInput({detail: {value: '咖'}});
	page.onInput({detail: {value: '咖啡'}});
	await new Promise(r => setTimeout(r, 450)); await flush();
	let url = requests.find(r => r[0].startsWith('/api/v1/entries?') && r[0].includes('q='))[0];
	assert.equal(new URL('https://example.test' + url).searchParams.get('q'), '咖啡');
	page.setKind({currentTarget: {dataset: {value: 'expense'}}}); await flush();
	url = requests.filter(r => r[0].startsWith('/api/v1/entries?') && r[0].includes('kind=expense')).at(-1)[0];
	assert.ok(url.includes('q=' + encodeURIComponent('咖啡')));
	page.setKind({currentTarget: {dataset: {value: 'refund'}}});
	assert.equal(page.data.kind, 'expense');
	page.clearInput(); await flush();
	assert.equal(page.data.keyword, '');
});
test('search opens details for a tapped entry', async () => {
	const {page, navigations, app} = load('search');
	await page.onLoad(); await page.load(); await flush();
	page.edit({currentTarget: {dataset: {id: 1}}});
	assert.deepEqual(navigations, ['/pages/entry-detail/index?id=1']);
	page.goBack();
	assert.equal(navigations[navigations.length - 1], 'back');
});

test('calendar ignores the old date request when a later selection finishes first', async () => {
 let first, second;
 const {page}=load('calendar',url=>url.startsWith('/api/v1/entries?')?new Promise(resolve=>{if(url.includes('2026-10-22')) first=resolve;else second=resolve;}):undefined);
 await page.onLoad({month:'2026-10'});
 const a=page.tapDay({currentTarget:{dataset:{key:'2026-10-22'}}});
 const b=page.tapDay({currentTarget:{dataset:{key:'2026-10-23'}}});
 second({items:[entry],total:1});await b;
 first({items:[],total:0});await a;
 assert.equal(page.data.selected,'2026-10-23');
 assert.equal(page.data.dayGroups.length,1);
});
test('clearing search invalidates an outstanding result', async () => {
 let resolve;
 const {page}=load('search',url=>url.startsWith('/api/v1/entries?')?new Promise(r=>resolve=r):undefined);
 page.onLoad();page.data.keyword='coffee';const pending=page.load();
 page.clearInput();resolve(response);await pending;
 assert.equal(page.data.searched,false);assert.equal(page.data.groups.length,0);
});
test('search refresh clears cancelled pagination and can resume loading',async()=>{
 const {page}=load('search');page.onLoad();await page.load();
 page.setData({loadingMore:true});page.onHide();page.onShow();await flush();
 assert.equal(page.data.loadingMore,false);assert.equal(page.data.hasMore,true);
});
test('search resumes a query interrupted by hide before the first result',async()=>{
 let first;let calls=0;
 const {page}=load('search',url=>url.startsWith('/api/v1/entries?')&&calls++===0?new Promise(r=>first=r):undefined);
 page.onLoad();page.data.keyword='coffee';const pending=page.load();
 page.onHide();page.onShow();await flush();
 first(response);await pending;
 assert.equal(page.data.searched,true);assert.equal(page.data.loading,false);
});

// The ledger page refreshes its identity card when returning from settings.
test('ledger onShow refreshes a renamed ledger and its icon', async () => {
 let ledger = {id: 1, name: '我的账本', icon: '📒'};
 const {page} = load('ledger', url => url === '/api/v1/ledgers/me' ? ledger : undefined);
 page.onShow(); await flush();
 assert.equal(page.data.ledgerName, '我的账本');
 ledger = {id: 1, name: '旅行基金', icon: '✈️'};
 page.onShow(); await flush();
 assert.equal(page.data.ledgerName, '旅行基金'); assert.equal(page.data.ledgerIcon, '✈️');
});

test('ledger header prefers the saved user avatar and refreshes on return from settings', async () => {
 let user = {id: 1, avatar_url: '/api/v1/avatars/first.jpg'};
 const {page, navigations} = load('ledger', undefined, 'admin', {
  config: () => ({baseURL: 'https://api.example.test'}), session: () => ({user}), me: async () => ({...user})
 });
 await page.load();
 assert.equal(page.data.avatarSrc, 'https://api.example.test/api/v1/avatars/first.jpg');
 user = {id: 1, avatar_url: '/api/v1/avatars/replaced.jpg'};
 page.onShow(); await flush();
 assert.equal(page.data.avatarSrc, 'https://api.example.test/api/v1/avatars/replaced.jpg');
 page.goSettings(); assert.equal(navigations.at(-1), '/pages/settings/index');
});
test('ledger clears a previous avatar when the current user has none', async () => {
 let cached = {id: 1, avatar_url: '/api/v1/avatars/cached.jpg'};
 let current = {id: 1, avatar_url: ''};
 const {page} = load('ledger', url => url === '/api/v1/ledgers/me' ? {name: '旅行基金',icon: '✈️'} : undefined, 'admin', {
  config: () => ({baseURL: 'https://api.example.test'}), session: () => ({user: cached}), me: async () => current
 });
 await page.load();assert.equal(page.data.avatarSrc, '');assert.equal(page.data.ledgerIcon, '✈️');
 current = cached;await page.load();assert.ok(page.data.avatarSrc);
 cached = current = {id: 2, avatar_url: ''};
 const loading = page.load();assert.equal(page.data.avatarSrc, '');await loading;
 assert.equal(page.data.avatarSrc, '');
});
test('profile failure preserves only the current cached avatar and still loads ledger entries', async () => {
 const {page} = load('ledger', undefined, 'admin', {
  config: () => ({baseURL: 'https://api.example.test'}), session: () => ({user: {id:1,avatar_url:'/api/v1/avatars/cached.jpg'}}),
  me: async () => {throw new Error('profile unavailable');}
 });
 await page.load();assert.equal(page.data.avatarSrc,'https://api.example.test/api/v1/avatars/cached.jpg');
 assert.equal(page.data.entries.length,1);assert.equal(page.data.error,'');
});
test('slow avatar refresh does not delay ledger content and ignores results after leaving', async () => {
 let finishProfile;
 const {page} = load('ledger', undefined, 'admin', {
  config: () => ({baseURL: 'https://api.example.test'}),
  me: () => new Promise(resolve => {finishProfile = resolve;})
 });
 const loading = page.load();await flush();
 assert.equal(page.data.loading,false);assert.equal(page.data.entries.length,1);
 page.onHide();
 finishProfile({id:1,avatar_url:'/api/v1/avatars/late.jpg'});
 await loading;await flush();assert.equal(page.data.avatarSrc,'');
});
test('failed current header image falls back to the icon but stale failures do not clear a new avatar', async () => {
 const {page} = load('ledger');await page.load();
 page.setData({avatarSrc:'https://example.test/new.jpg'});
 assert.equal(typeof page.onAvatarError, 'function');
 page.onAvatarError({currentTarget:{dataset:{src:'https://example.test/old.jpg'}}});
 assert.equal(page.data.avatarSrc,'https://example.test/new.jpg');
 page.onAvatarError({currentTarget:{dataset:{src:'https://example.test/new.jpg'}}});
 assert.equal(page.data.avatarSrc,'');assert.equal(page.data.ledgerIcon,'📒');
});

test('category editor includes candidate icons without duplicates and saves a selected icon', async () => {
 const {page,requests}=load('categories');
 await page.load();page.open();
 const candidates=['🎫','🏥','🍼','🏆','🥇','💎','🌱','🛠️','📦','⏰','💪','🌃','🥐','🥞','🍞','🍛','🥘','🍲','🥗','🍽️','🍗','🍻','🥟','🛒','💳','🏬','🔖','🗂️','🍜','🚗','🚌','🚇','☕','🏠','💼','🏦','🧧','💻','📊','💸','🍀','💰'];
 for(const icon of candidates) assert.ok(page.data.icons.includes(icon), 'missing candidate '+icon);
 assert.equal(new Set(page.data.icons).size,page.data.icons.length);
 page.pickIcon({currentTarget:{dataset:{icon:'🥐'}}});page.setData({name:'新早餐',order:'50'});
 await page.save();
 const sent=requests.find(r=>r[0]==='/api/v1/categories'&&r[1]==='POST');
 assert.equal(sent[2].icon,'🥐');
});

test('category editor supports line icons and switches back to emoji', async () => {
 const {page,requests}=load('categories');await page.load();page.open();
 assert.equal(typeof page.pickSystemIcon,'function');
 page.pickSystemIcon({currentTarget:{dataset:{key:'pet-paw'}}});page.setData({name:'宠物',order:'10'});
 await page.save();assert.equal(requests.find(r=>r[1]==='POST')[2].icon_key,'pet-paw');
 page.open();page.pickSystemIcon({currentTarget:{dataset:{key:'pet-paw'}}});page.pickIcon({currentTarget:{dataset:{icon:'🐱'}}});
 assert.equal(page.data.iconKey,'');
});


test('system icon banner counts only builtins and remembers dismissal for the current user/version', async () => {
 const rows=[{...categories[0],system_icon_key:'dining',icon_key:''},{...categories[1],system_icon_key:'transport',icon_key:'transport'},{...categories[2],system_icon_key:'',icon_key:''}];
 const saved=new Map();
 const wx={getStorageSync:k=>saved.get(k),setStorageSync:(k,v)=>saved.set(k,v),getAccountInfoSync:()=>({miniProgram:{version:'1.2'}})};
 const first=load('categories',url=>url==='/api/v1/categories'?rows:undefined,'admin',{},wx);
 await first.page.load();assert.equal(first.page.data.emojiCount,1);assert.equal(first.page.data.showIconBanner,true);
 first.page.dismissIconBanner();
 const again=load('categories',url=>url==='/api/v1/categories'?rows:undefined,'admin',{},wx);await again.page.load();assert.equal(again.page.data.showIconBanner,false);
 const next=load('categories',url=>url==='/api/v1/categories'?rows:undefined,'admin',{}, {...wx,getAccountInfoSync:()=>({miniProgram:{version:'1.3'}})});await next.page.load();assert.equal(next.page.data.showIconBanner,true);
});

test('unifying system icons needs confirmation and prevents overlapping requests', async () => {
 let modal,release;
 const rows=[{...categories[0],system_icon_key:'dining',icon_key:''}];
 const {page,requests}=load('categories',(url,method)=>url==='/api/v1/categories'?rows:url==='/api/v1/categories/system-icons'?new Promise(r=>{release=r;}):undefined,'admin',{}, {showModal:opts=>{modal=opts;}});
 await page.load();page.unifySystemIcons();assert.equal(page.data.saving,true);
 assert.match(modal.content,/包括你手动设置的 Emoji/);modal.success({confirm:false});await flush();
 assert.equal(requests.some(r=>r[0].endsWith('/system-icons')),false);assert.equal(page.data.saving,false);
 page.unifySystemIcons();const pending=modal.success({confirm:true});page.unifySystemIcons();
 assert.equal(requests.filter(r=>r[0].endsWith('/system-icons')).length,1);release({updated:1});await pending;
 assert.equal(page.data.saving,false);
});

test('saving an emoji category omits icon_key for legacy backend compatibility',async()=>{
 const {page,requests}=load('categories');await page.load();page.open();
 page.setData({name:'旅行',order:'10'});page.pickIcon({currentTarget:{dataset:{icon:'✈️'}}});await page.save();
 const sent=requests.find(r=>r[0]==='/api/v1/categories'&&r[1]==='POST');assert.ok(sent);assert.equal('icon_key' in sent[2],false);assert.equal(sent[2].icon,'✈️');
});

test('ledger renders planned daily budget across normal, overspent, unset, and legacy fallback responses', async () => {
 const decStats = {
  ...statsResponse,
  label: '2026年12月',
  start: '2026-12-01',
  end: '2026-12-31',
  budget: {total_cent: 250000, remaining_cent: 151801, remaining_daily_cent: 7228, daily_budget_cent: 8064},
 };
 const normal = load('ledger', url => url.startsWith('/api/v1/stats?') ? decStats : undefined);
 normal.page.setData({month: '2026-12', ref: '2026-12-01'});
 await normal.page.load(); await flush();
 assert.equal(normal.page.data.budget.dailyBudgetShown, true);
 assert.equal(normal.page.data.budget.dailyBudget, '80.64');
 assert.equal(normal.page.data.budget.daily, '72.28');

 const overspent = load('ledger', url => url.startsWith('/api/v1/stats?') ? {
  ...decStats,
  budget: {total_cent: 250000, remaining_cent: -5000, remaining_daily_cent: null, daily_budget_cent: 8064},
 } : undefined);
 overspent.page.setData({month: '2026-12', ref: '2026-12-01'});
 await overspent.page.load(); await flush();
 assert.equal(overspent.page.data.overspent, true);
 assert.equal(overspent.page.data.budget.dailyShown, false);
 assert.equal(overspent.page.data.budget.dailyBudgetShown, true);
 assert.equal(overspent.page.data.budget.dailyBudget, '80.64');

 const unset = load('ledger', url => url.startsWith('/api/v1/stats?') ? {
  ...decStats,
  budget: {total_cent: null, remaining_cent: null, remaining_daily_cent: null, daily_budget_cent: null},
 } : undefined);
 await unset.page.load(); await flush();
 assert.equal(unset.page.data.budgetSet, false);
 assert.equal(unset.page.data.budget.dailyBudgetShown, false);
 assert.equal(unset.page.data.budget.dailyBudget, '');

 const legacyDec = load('ledger', url => url.startsWith('/api/v1/stats?') ? {
  ...decStats,
  budget: {total_cent: 250000, remaining_cent: 151801, remaining_daily_cent: 7228},
 } : undefined);
 legacyDec.page.setData({month: '2026-12', ref: '2026-12-01'});
 await legacyDec.page.load(); await flush();
 assert.equal(legacyDec.page.data.budget.dailyBudgetShown, true);
 assert.equal(legacyDec.page.data.budget.dailyBudget, '80.64');

 const legacyLeapFeb = load('ledger', url => url.startsWith('/api/v1/stats?') ? {
  ...decStats,
  label: '2028年2月',
  start: '2028-02-01',
  end: '2028-02-29',
  budget: {total_cent: 250000, remaining_cent: 200000, remaining_daily_cent: null},
 } : undefined);
 legacyLeapFeb.page.setData({month: '2028-02', ref: '2028-02-01'});
 await legacyLeapFeb.page.load(); await flush();
 assert.equal(legacyLeapFeb.page.data.budget.dailyBudgetShown, true);
 assert.equal(legacyLeapFeb.page.data.budget.dailyBudget, '86.20');

 const zeroBudget = load('ledger', url => url.startsWith('/api/v1/stats?') ? {
  ...decStats,
  budget: {total_cent: 0, remaining_cent: 0, remaining_daily_cent: null},
 } : undefined);
 zeroBudget.page.setData({month: '2026-12', ref: '2026-12-01'});
 await zeroBudget.page.load(); await flush();
 assert.equal(zeroBudget.page.data.budgetSet, true);
 assert.equal(zeroBudget.page.data.budget.dailyBudgetShown, true);
 assert.equal(zeroBudget.page.data.budget.dailyBudget, '0.00');

 // Logged-in -> guest transition must clear stale budget & dailyBudgetShown
 normal.page.loadGuest();
 assert.equal(normal.page.data.guest, true);
 assert.equal(normal.page.data.budgetSet, false);
 assert.equal(normal.page.data.budget.dailyBudgetShown, false);
 assert.equal(normal.page.data.budget.dailyBudget, '');

 const wxml = fs.readFileSync(path.resolve(__dirname, '../pages/ledger/index.wxml'), 'utf8');
 assert.match(wxml, /class="budget-main"[\s\S]*over-badge[\s\S]*class="budget-daily-plan"/);
 assert.match(wxml, /wx:if="\{\{budgetSet && budget\.dailyBudgetShown\}\}"/);
 assert.match(wxml, /日均预算/);
 assert.match(wxml, /budget\.dailyBudget/);
});

import './style.css';
import { createClient } from '@supabase/supabase-js';

const app = document.querySelector('#app');
const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
);

const DEMO_EMAIL = '000000000@hufs.ac.kr';
let itemsCache = [];
let pendingBorrowItem = null;
let adminAuth = null;

const labels = {
  pending: '승인 대기',
  borrowed: '대여 중',
  return_requested: '반납 요청',
  returned: '반납 완료',
  rejected: '거절',
  cancelled: '취소'
};

async function callApi(body) {
  const { data, error } = await supabase.functions.invoke('bright-api', { body });

  if (error) {
    let message = error.message;
    if (typeof error.context?.json === 'function') {
      try {
        const result = await error.context.json();
        message = result.error || result.message || message;
      } catch { /* 응답 본문이 JSON이 아닐 수 있음 */ }
    }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
async function showMyLoans() {
  app.innerHTML = `
    <main>
      <h2>내 대여 현황</h2>
      <p>신청한 물품의 진행 상태를 확인할 수 있습니다.</p>
      <select id="myLoansFilter">
      <option value="active" selected>진행 중인 대여</option>
      <option value="pending">승인 대기</option>
      <option value="borrowed">대여 승인</option>
      <option value="returned">반납 완료</option>
      <option value="rejected">신청 거절</option>
      <option value="overdue">연체</option>
      <option value="all">전체 내역</option>
    </select>
      <div id="myLoansList">불러오는 중...</div>

      <button class="secondary" id="refreshMyLoans">
        현황 새로고침
      </button>

      <button class="secondary" id="myLoansBack">
        돌아가기
      </button>
    </main>
  `;

  document.querySelector('#myLoansBack')
    .addEventListener('click', showItems);

  document.querySelector('#refreshMyLoans')
    .addEventListener('click', showMyLoans);

  const list = document.querySelector('#myLoansList');

  try {
    const response = await callApi({
      action: 'my_loans'
    });

    const loans = response.loans || [];

    list.replaceChildren();

    if (loans.length === 0) {
      list.textContent = '아직 대여 신청 내역이 없습니다.';
      return;
    }

    const labels = {
      pending: '승인 대기',
      borrowed: '대여 승인',
      rejected: '신청 거절',
      returned: '반납 완료',
      return_requested: '반납 확인 대기',
      cancelled: '신청 취소'
    };

    const formatDate = value =>
      new Date(value).toLocaleString('ko-KR', {
        timeZone: 'Asia/Seoul'
      });

    loans.forEach(loan => {
      const card = document.createElement('div');
      card.className = 'my-loan-card';

      const overdue =
        loan.status === 'borrowed' &&
        loan.due_at &&
        new Date(loan.due_at) < new Date();

      const name = document.createElement('h3');
      name.textContent =
        loan.items?.item_name || '대여 물품';

      const status = document.createElement('p');
      status.className = 'my-loan-status';
status.dataset.status = overdue ? 'overdue' : loan.status;
card.dataset.status = overdue ? 'overdue' : loan.status;
      status.textContent = overdue
        ? '연체'
        : labels[loan.status] || loan.status;

      const requested = document.createElement('p');
      requested.textContent =
        '신청 일시: ' + formatDate(loan.requested_at);

      card.append(name, status, requested);

      if (loan.due_at) {
        const due = document.createElement('p');
        due.textContent =
          '반납 기한: ' + formatDate(loan.due_at);

        card.appendChild(due);
      }

      if (loan.returned_at) {
        const returned = document.createElement('p');
        returned.textContent =
          '반납 일시: ' + formatDate(loan.returned_at);

        card.appendChild(returned);
      }

      if (loan.status === 'pending') {
        const notice = document.createElement('p');
        notice.textContent =
          '승인 결과는 이메일로 안내드립니다.';
        card.appendChild(notice);
      }

      list.appendChild(card);
    });
    const filter = document.querySelector('#myLoansFilter');

    function filterMyLoans() {
      const selected = filter.value;
      const activeStatuses = [
        'pending',
        'borrowed',
        'overdue',
        'return_requested'
      ];
    
      const cards = list.querySelectorAll('.my-loan-card');
    
      cards.forEach(card => {
        const status = card.dataset.status;
    
        card.hidden = !(
          selected === 'all' ||
          (selected === 'active' &&
            activeStatuses.includes(status)) ||
          selected === status
        );
      });
      let emptyMessage = list.querySelector('#myLoansEmpty');

if (!emptyMessage) {
  emptyMessage = document.createElement('p');
  emptyMessage.id = 'myLoansEmpty';
  list.appendChild(emptyMessage);
}

const emptyLabels = {
  active: '진행 중인 대여가 없습니다.',
  pending: '승인 대기 중인 신청이 없습니다.',
  borrowed: '승인된 대여 내역이 없습니다.',
  returned: '반납 완료 내역이 없습니다.',
  rejected: '거절된 신청 내역이 없습니다.',
  overdue: '연체된 물품이 없습니다.',
  all: '대여 내역이 없습니다.'
};

emptyMessage.textContent =
  emptyLabels[selected] || '해당하는 대여 내역이 없습니다.';

emptyMessage.hidden =
  [...cards].some(card => !card.hidden);
      
    }
    
    filter.addEventListener('change', filterMyLoans);
    filterMyLoans();
  } catch (error) {
    list.textContent = error.message;
  }
}
function getLoanDueDate(loan) {
  // DB에 반납 기한이 저장된 경우
  if (loan.due_at) {
    return new Date(loan.due_at);
  }

  // 승인 기록이 없으면 계산 불가
  if (!loan.approved_at) {
    return null;
  }

  const approved = new Date(loan.approved_at);

  const seoulDate = new Date(
    approved.getTime() + 9 * 60 * 60 * 1000
  ).toISOString().slice(0, 10);

  const due = new Date(`${seoulDate}T17:50:00+09:00`);

  if (approved >= due) {
    due.setTime(due.getTime() + 86400000);
  }

  return due;
}


// Practice flow: actual authenticated email, isolated demo records only.
const DEMO_ICONS = {
  '우산': '☂️', '보조배터리': '🔋', '계산기': '🧮', '독서대': '📚',
  '노트북 충전기': '💻', '핸드폰 충전기': '🔌', '휴대폰 충전기': '🔌'
};

async function showDemo(mode = 'choose', notice = '', adminView = 'loans') {
  app.innerHTML = `
    <main class="rentflow-demo">
      <header class="demo-header">
        <div><p class="demo-eyebrow">RENTFLOW · 체험 모드</p><h2>RentFlow 서비스 체험</h2></div>
        <button class="secondary demo-small" id="demoHome" type="button">← 홈으로</button>
      </header>
      <p class="demo-disclaimer">체험용 신청입니다. 실제 물품·재고·연체 기록에는 반영되지 않습니다.</p>
      <p id="demoNotice" class="demo-notice" role="status" aria-live="polite" ${notice ? '' : 'hidden'}></p>
      <div id="demoContent" class="demo-content">불러오는 중...</div>
    </main>`;
  document.querySelector('#demoHome').onclick = showIntro;
  const content = document.querySelector('#demoContent');
  const status = document.querySelector('#demoNotice');
  const say = text => { status.textContent = text; status.hidden = !text; };
  say(notice);
  const el = (tag, text, className = '') => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const button = (label, fn, secondary = false) => {
    const b = el('button', label, secondary ? 'secondary' : '');
    b.type = 'button';
    b.onclick = async () => {
      b.disabled = true;
      try { await fn(); } catch (error) { if (status.isConnected) say(error.message || String(error)); }
      finally { if (b.isConnected) b.disabled = false; }
    };
    return b;
  };
  const panel = (heading, description) => {
    const p = el('section', undefined, 'demo-panel');
    p.append(el('h3', heading));
    if (description) p.append(el('p', description, 'demo-muted'));
    return p;
  };
  const roleCards = () => {
    const grid = el('div', undefined, 'demo-role-grid');
    for (const role of [
      { id: 'student', mark: '🎓', title: '학생 화면', desc: '재고 확인 · 대여 신청 · 내 대여 현황', action: '학생으로 체험하기' },
      { id: 'admin', mark: '🛠️', title: '관리자 화면', desc: '신청 승인·거절 · 반납 처리 · 재고 및 물품 관리', action: '관리자로 체험하기' }
    ]) {
      const card = el('section', undefined, 'demo-role-card');
      card.append(el('span', role.mark, 'demo-role-icon'), el('h3', role.title), el('p', role.desc, 'demo-muted'));
      card.append(button(role.action + ' →', () => showDemo(role.id), role.id === 'admin'));
      grid.append(card);
    }
    return grid;
  };
  if (mode === 'choose') {
    content.replaceChildren(el('h3', '어떤 화면을 체험하시겠어요?'), roleCards(),
      el('p', '학생 화면에서 신청한 뒤 관리자 화면에서 승인하고, 다시 학생 화면에서 상태를 확인해 보세요. 학교 이메일 인증은 한 번만 하면 됩니다.', 'demo-tip'));
    return;
  }
  try {
    const { data, error } = await supabase.auth.getUser();
    if (!content.isConnected) return;
    const user = data?.user;
    if (error || !user?.email_confirmed_at || !/^[^\s@]+@hufs\.ac\.kr$/i.test(user.email || '')) {
      content.innerHTML = `
        <section class="demo-panel demo-auth">
          <h3>학교 이메일 인증 · ${mode === 'admin' ? '관리자' : '학생'} 체험</h3>
          <p>승인·거절·반납 안내 메일이 이 주소로 발송됩니다.</p>
          <label for="demoEmail">학교 이메일</label>
          <input id="demoEmail" type="email" placeholder="example@hufs.ac.kr" autocomplete="email">
          <button id="demoSendOtp" type="button">인증번호 받기</button>
          <label for="demoOtp">인증번호</label>
          <input id="demoOtp" type="text" inputmode="numeric" maxlength="8" autocomplete="one-time-code" placeholder="8자리 인증번호">
          <button id="demoVerifyOtp" type="button">인증번호 확인</button>
        </section>`;
      const emailValue = () => {
        const email = content.querySelector('#demoEmail').value.trim().toLowerCase();
        if (!/^[^\s@]+@hufs\.ac\.kr$/.test(email)) throw new Error('학교 이메일을 입력해 주세요.');
        return email;
      };
      const send = button('인증번호 받기', async () => {
        const { error } = await supabase.auth.signInWithOtp({ email: emailValue() });
        if (error) throw error;
        say('인증번호를 발송했습니다. 이메일을 확인해 주세요.');
      });
      content.querySelector('#demoSendOtp').replaceWith(send);
      const verify = button('인증번호 확인', async () => {
        const email = emailValue();
        const token = content.querySelector('#demoOtp').value.trim();
        if (!/^\d{8}$/.test(token)) throw new Error('8자리 인증번호를 입력해 주세요.');
        const { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
        if (error) throw error;
        if (!data?.session) throw new Error('로그인 세션 확인 실패');
        await showDemo(mode, '학교 이메일 인증 완료!', adminView);
      });
      content.querySelector('#demoVerifyOtp').replaceWith(verify);
      content.append(button('← 체험 화면 선택', () => showDemo(), true));
      return;
    }
    const response = await callApi({ action: 'demo_list' });
    if (!content.isConnected) return;
    const loans = response.loans || [];
    const active = loans.some(l => ['pending', 'borrowed'].includes(l.status));
    if (!Array.isArray(response.items) || !Number.isInteger(response.remaining) || !Number.isInteger(response.limit)) {
      throw new Error('체험용 재고 서버 업데이트를 확인해 주세요.');
    }
    const remaining = response.remaining;
    const limit = response.limit;
    const stock = response.items.map(item => ({
      id: item.item_id, name: item.item_name,
      icon: Object.hasOwn(DEMO_ICONS, item.item_name) ? DEMO_ICONS[item.item_name] : '📦',
      total: Number(item.total_quantity), borrowed: Number(item.borrowed),
      available: Number(item.available_quantity), active: item.is_active
    }));
    content.replaceChildren();
    const toolbar = el('div', undefined, 'demo-toolbar');
    toolbar.append(el('p', '✓ 학교 이메일 인증 완료 · ' + user.email, 'demo-identity'));
    const logout = button('로그아웃', async () => {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      await showDemo();
    }, true);
    logout.classList.add('demo-small'); toolbar.append(logout); content.append(toolbar);
    const tabs = el('nav', undefined, 'demo-role-tabs');
    for (const [id, title] of [['student', '🎓 학생 화면'], ['admin', '🛠️ 관리자 화면']]) {
      const tab = button(title, () => showDemo(id), id !== mode);
      tab.classList.toggle('demo-selected', id === mode);
      tab.setAttribute('aria-current', id === mode ? 'page' : 'false'); tabs.append(tab);
    }
    content.append(tabs);
    const quantityInput = (value, label, min = 0) => {
      const input = el('input'); input.type = 'number'; input.min = String(min);
      input.max = '999'; input.step = '1'; input.value = String(value);
      input.setAttribute('aria-label', label); return input;
    };
    const readQuantity = (input, min) => {
      const quantity = Number(input.value);
      if (!input.value.trim() || !Number.isSafeInteger(quantity) || quantity < min || quantity > 999) {
        throw new Error(`${min}~999 사이의 정수 수량을 입력해 주세요.`);
      }
      return quantity;
    };
    const inventory = (allowRequest) => {
      const box = panel(allowRequest ? '현재 대여 가능 물품' : '체험용 재고 현황',
        '개인별 가상 재고입니다. 승인 시 차감되고 반납 시 복구됩니다.');
      const grid = el('div', undefined, 'demo-inventory-grid');
      const visibleStock = stock.filter(item => item.active);
      if (!visibleStock.length) grid.append(el('p', '등록된 대여 가능 물품이 없습니다.', 'demo-empty'));
      for (const item of visibleStock) {
        const card = el('article', undefined, 'demo-item-card');
        card.append(el('span', item.icon, 'demo-item-icon'), el('h4', item.name),
          el('p', '남은 수량', 'demo-muted'), el('strong', `${item.available} / ${item.total}개`, 'demo-count'));
        const track = el('div', undefined, 'demo-track');
        track.setAttribute('aria-label', `남은 재고 ${item.available}개 / 전체 ${item.total}개`);
        const fill = el('div', undefined, 'demo-fill'); fill.style.width = `${item.total > 0 ? Math.max(0, Math.min(100, item.available / item.total * 100)) : 0}%`;
        track.append(fill); card.append(track);
        if (allowRequest) {
          const b = button('대여 신청', async () => {
            if (!confirm(`${item.name} 체험용 대여를 신청할까요?`)) return;
            await callApi({ action: 'demo_request', itemName: item.name });
            await showDemo('student', '신청 완료! 관리자 화면에서 승인해 보세요.');
          });
          b.disabled = active || remaining === 0 || item.available === 0;
          if (b.disabled) b.textContent = active ? '진행 중인 신청 있음' : remaining === 0 ? '오늘 체험 한도 도달' : '대여 불가';
          card.append(b);
        } else {
          card.append(el('p', `대여 중 ${item.borrowed}개`, 'demo-muted'));
          const edit = el('div', undefined, 'demo-stock-edit');
          const input = quantityInput(item.total, `${item.name} 전체 수량`, item.borrowed);
          edit.append(input, button('수량 변경', async () => {
            const totalQuantity = readQuantity(input, item.borrowed);
            await callApi({ action: 'demo_update_quantity', itemId: item.id, totalQuantity });
            await showDemo('admin', '체험용 재고 수량을 변경했습니다.', 'stock');
          }));
          card.append(el('p', '전체 수량 수정', 'demo-muted'), edit);
        }
        grid.append(card);
      }
      box.append(grid); return box;
    };
    const itemSettings = () => {
      const box = panel('대여 물품 설정', '본인의 체험용 물품만 등록하거나 제외·복구할 수 있습니다. 실제 물품 목록은 변경되지 않습니다.');
      const form = el('div', undefined, 'demo-add-form');
      const name = el('input'); name.type = 'text'; name.maxLength = 100;
      name.placeholder = '예: 독서대'; name.setAttribute('aria-label', '신규 물품명');
      const quantity = quantityInput(1, '신규 물품 수량', 1);
      form.append(name, quantity, button('＋ 물품 추가', async () => {
        const itemName = name.value.trim();
        if (!itemName) throw new Error('물품명을 입력해 주세요.');
        await callApi({ action: 'demo_add_item', itemName, totalQuantity: readQuantity(quantity, 1) });
        await showDemo('admin', '체험용 물품을 추가했습니다.', 'items');
      }));
      box.append(el('h4', '신규 물품 등록'), form);
      const renderGroup = (active) => {
        const group = el('div', undefined, 'demo-settings-list');
        const entries = stock.filter(item => item.active === active);
        if (!entries.length) group.append(el('p', '해당하는 물품이 없습니다.', 'demo-empty'));
        for (const item of entries) {
          const row = el('div', undefined, 'demo-settings-row');
          const info = el('div');
          info.append(el('strong', `${item.icon} ${item.name}`), el('p', `전체 ${item.total}개 · 대여 중 ${item.borrowed}개`, 'demo-muted'));
          row.append(info, button(active ? '품목 제외' : '품목 복구', async () => {
            if (active && !confirm(`${item.name}을(를) 대여 목록에서 제외할까요?`)) return;
            await callApi({ action: 'demo_set_item_active', itemId: item.id, isActive: !active });
            await showDemo('admin', active ? '체험용 물품을 제외했습니다.' : '체험용 물품을 복구했습니다.', 'items');
          }, true));
          group.append(row);
        }
        return group;
      };
      box.append(el('h4', '등록된 물품'), renderGroup(true));
      const excluded = el('details', undefined, 'demo-excluded');
      excluded.append(el('summary', `제외된 물품 (${stock.filter(item => !item.active).length})`), renderGroup(false));
      box.append(excluded); return box;
    };
    const records = (admin) => {
      const box = panel(admin ? '대여 신청 목록' : '내 대여 현황', admin ? '본인이 신청한 체험 기록만 관리할 수 있습니다.' : '관리자 화면에서 처리하면 상태가 변경됩니다.');
      const filter = el('select'); filter.setAttribute('aria-label', '대여 상태 필터');
      for (const [value, title] of [['active', '진행 중인 대여'], ['all', '전체 내역'], ['pending', '승인 대기'], ['borrowed', '대여 중'], ['returned', '반납 완료'], ['rejected', '신청 거절']]) {
        const opt = el('option', title); opt.value = value; filter.append(opt);
      }
      const list = el('div', undefined, 'demo-record-grid');
      const empty = el('p', '해당하는 대여 기록이 없습니다.', 'demo-empty');
      const render = () => {
        list.replaceChildren();
        const visible = loans.filter(l => filter.value === 'all' || (filter.value === 'active' ? ['pending', 'borrowed'].includes(l.status) : l.status === filter.value));
        empty.hidden = visible.length > 0;
        for (const loan of visible) {
          const card = el('article', undefined, 'demo-loan-card');
          const top = el('div', undefined, 'demo-loan-top');
          top.append(el('strong', loan.item_name), el('span', labels[loan.status] || loan.status, `demo-status demo-status-${loan.status}`)); card.append(top);
          const addDate = (label, value) => { if (value) card.append(el('p', label + new Date(value).toLocaleString('ko-KR', {timeZone:'Asia/Seoul'}), 'demo-muted')); };
          addDate('신청: ', loan.requested_at); addDate('반납 기한: ', loan.due_at); addDate('반납: ', loan.returned_at);
          if (admin) {
            const actions = el('div', undefined, 'demo-actions');
            const actionButton = (label, action, secondary = false) => button(label, async () => {
              if (action === 'demo_reject' && !confirm('이 체험 신청을 거절할까요?')) return;
              const result = await callApi({ action, loanId: loan.loan_id });
              await showDemo('admin', result.mailSent ? '처리 완료! 안내 메일을 발송했습니다. 받은 편지함을 확인해 주세요.' : '처리 완료. 다만 안내 메일 발송에 실패했습니다.');
            }, secondary);
            if (loan.status === 'pending') actions.append(actionButton('대여 승인', 'demo_approve'), actionButton('신청 거절', 'demo_reject', true));
            if (loan.status === 'borrowed') actions.append(actionButton('반납 확정', 'demo_return'));
            if (actions.childElementCount) card.append(actions);
          }
          list.append(card);
        }
      };
      filter.onchange = render; box.append(filter, list, empty); render(); return box;
    };
    if (mode === 'student') {
      const head = panel('학생 · 대여 신청', active ? '진행 중인 체험을 관리자 화면에서 완료해 주세요.' : `오늘 남은 체험 신청 횟수: ${remaining} / ${limit}회`);
      if (active) head.append(button('관리자 화면에서 처리하기 →', () => showDemo('admin'), true));
      content.append(head, inventory(true), records(false));
    } else {
      const head = panel('관리자 · 대여 업무 관리', '내 체험 신청과 재고만 관리할 수 있습니다. 실제 관리자 권한 및 실제 재고에는 영향을 주지 않습니다.');
      const stats = el('div', undefined, 'demo-stats');
      for (const [key, title] of [['pending','승인 대기'],['borrowed','대여 중'],['returned','반납 완료'],['rejected','신청 거절']]) {
        const stat = el('div', undefined, 'demo-stat'); stat.append(el('span', title, 'demo-muted'), el('strong', `${loans.filter(l => l.status === key).length}건`)); stats.append(stat);
      }
      head.append(stats); content.append(head);
      const nav = el('nav', undefined, 'demo-role-tabs demo-admin-tabs');
      for (const [key,title] of [['loans','대여 관리'],['stock','재고 관리'],['items','대여 물품 설정']]) {
        const b = button(title, () => showDemo('admin', '', key), key !== adminView); b.setAttribute('aria-current', key === adminView ? 'page' : 'false'); nav.append(b);
      }
      content.append(nav, adminView === 'stock' ? inventory(false) : adminView === 'items' ? itemSettings() : records(true));
    }
    const footer = el('div', undefined, 'demo-footer');
    footer.append(button('새로고침', () => showDemo(mode, '', adminView), true), button('← 체험 화면 선택', () => showDemo(), true)); content.append(footer);
  } catch (error) {
    if (!content.isConnected) return;
    content.replaceChildren(button('다시 시도', () => showDemo(mode, '', adminView), true));
    say(error.message || String(error));
  }
}

function showIntro() {
  app.innerHTML = `
    <main style="
      background: #FAF7F2;
      min-height: 100vh;
      max-width: 440px;
      padding: 28px 24px;
      justify-content: space-between;
      gap: 0;
    ">

      <div style="
        width: 100%;
        display: flex;
        justify-content: space-between;
        align-items: center;
      ">
        <span style="
          color: #8C7968;
          font-size: 13px;
          font-weight: 600;
        ">서양어대학 학생회</span>

        <span style="color: #D0A989;">✦</span>
      </div>

      <section style="
        width: 100%;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 20px;
      ">

        <div style="
          width: 164px;
          height: 164px;
          border-radius: 50%;
          background: #F1EAE0;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 88px;
        ">🦉</div>

        <h1 style="
          color: #514C48;
          font-size: 25px;
          line-height: 1.5;
          letter-spacing: -0.7px;
          margin: 0;
          word-break: keep-all;
        ">
          빌리는 일도, 더 간편하게.
        </h1>

        <p style="
          color: #93877A;
          font-size: 14px;
          line-height: 1.7;
          margin: 0 0 14px;
        ">
          재고 확인부터 대여 신청까지, 한곳에서.
        </p>

        <button id="startBtn" style="
          width: 100%;
          max-width: 340px;
          padding: 17px;
          border-radius: 16px;
          background: #D6E6DB;
          color: #365741;
          font-size: 16px;
          font-weight: 700;
          border: 1px solid #BFD3C4;
          cursor: pointer;
        ">
          대여하러 가기 →
        </button>
        <button id="demoBtn" class="secondary" style="width:100%;max-width:340px; padding:14px; border-radius:16px;">
          서비스 체험하기 (학생 · 관리자)
        </button>

      </section>

      <button id="introAdminBtn" style="
        width: auto;
        background: transparent;
        border: none;
        color: #93877A;
        font-size: 12px;
        font-weight: 500;
        padding: 10px;
        cursor: pointer;
      ">
        관리자 로그인
      </button>

    </main>
  `;

  document.querySelector('#startBtn')
    .addEventListener('click', showItems);

  document.querySelector('#demoBtn').addEventListener('click', () => showDemo());

  document.querySelector('#introAdminBtn')
    .addEventListener('click', showAdminLogin);
}


async function showItems() {
  app.innerHTML = `
    <main>
      <h2>현재 대여 가능 물품 목록</h2>
      <div id="studentSession"></div>



      <section id="studentAuth" style="display: none;">
<h3>학교 이메일 인증</h3>
<p>@hufs.ac.kr로 끝나는 학교 이메일을 입력해 주세요.</p>

<input
  id="studentEmail"
  type="email"
  placeholder="example@hufs.ac.kr"
/>

<button id="sendOtpBtn" type="button">
  인증번호 받기
</button>

<input
  id="studentOtp"
  type="text"
  inputmode="numeric"
  maxlength="8"
  autocomplete="one-time-code"
  placeholder="8자리 인증번호"
/>

<button id="verifyOtpBtn" type="button">
  인증번호 확인
</button>

<p id="authStatus"></p>

</section>
<button id="myLoansBtn" class="secondary" style="display:none">
  내 대여 현황
</button>

<div id="inventory">불러오는 중...</div>

<button id="borrowBtn" disabled style="display:none">대여하기</button>
      
      <p>관리자이신가요?</p>
      <button id="adminBtn" class="secondary">관리자 로그인</button>
    </main>
  `;
  document.querySelector('#adminBtn').addEventListener('click', showAdminLogin);

const homeBackBtn = document.createElement('button');
homeBackBtn.textContent = '← 홈으로';
homeBackBtn.className = 'secondary';
homeBackBtn.style.cssText = `
  width: auto;
  padding: 9px 15px;
  align-self: flex-start;
  border-radius: 12px;
`;

homeBackBtn.addEventListener('click', showIntro);
document.querySelector('#studentSession').before(homeBackBtn);


const sessionBox = document.querySelector('#studentSession');
const { data: { user } } = await supabase.auth.getUser();

if (user?.email_confirmed_at && user.email) {
  const info = document.createElement('span');
  info.textContent = `✅ 인증 완료: ${user.email.slice(0, 2)}*******@hufs.ac.kr`;

  const logoutBtn = document.createElement('button');
  logoutBtn.textContent = '로그아웃';
  logoutBtn.className = 'secondary';

  logoutBtn.addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut();

    if (error) {
      alert('로그아웃 실패: ' + error.message);
      return;
    }

    pendingBorrowItem = null;
    await showItems();
  });

  sessionBox.append(info, logoutBtn);
  const myLoansBtn = document.querySelector('#myLoansBtn');
  myLoansBtn.style.display = ''; 
  myLoansBtn.addEventListener('click', showMyLoans);
}


document.querySelector('#sendOtpBtn')
.addEventListener('click', async () => {

  const email = document.querySelector('#studentEmail')
    .value.trim().toLowerCase();

  if (!/^[^\s@]+@hufs\.ac\.kr$/.test(email)) {
    alert('학교 이메일(@hufs.ac.kr)을 입력해 주세요.');
    return;
  }


  const button = document.querySelector('#sendOtpBtn');
  button.disabled = true;
  button.textContent = '인증번호 발송 중...';
  

  try {
    const { error } = await supabase.auth.signInWithOtp({
      email: email
    });

    if (error) throw error;

    alert('인증 메일을 요청했어요! 이메일을 확인해 주세요.');

  } catch (error) {
    alert('메일 요청 실패: ' + error.message);
  
} finally {
  button.disabled = false;
  button.textContent = '인증번호 받기';
}

});

document.querySelector('#verifyOtpBtn')
  .addEventListener('click', async () => {

    const email = document.querySelector('#studentEmail')
      .value.trim().toLowerCase();

    const token = document.querySelector('#studentOtp')
      .value.trim();

    const status = document.querySelector('#authStatus');
    const button = document.querySelector('#verifyOtpBtn');

    if (!/^[^\s@]+@hufs\.ac\.kr$/.test(email)) {
      status.textContent = '학교 이메일을 확인해 주세요.';
      return;
    }

    if (!/^\d{8}$/.test(token)) {
      status.textContent = '8자리 인증번호를 입력해 주세요.';
      return;
    }

    
button.disabled = true;
button.textContent = '인증번호 확인 중...';
status.textContent = '인증번호 확인 중...';


    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email,
        token,
        type: 'email'
      });

      if (error) throw error;
      if (!data.session) {
        throw new Error('로그인 세션을 확인하지 못했습니다.');
      }

      
const result = await callApi({ action: 'auth_check' });

if (
  !result?.verified ||
  result.email?.toLowerCase() !== email
) {
  throw new Error('서버에서 학교 이메일을 확인하지 못했습니다.');
}

status.textContent = '✅ 서버에서도 학교 이메일 인증 완료!';
document.querySelector('#studentOtp').value = '';

if (pendingBorrowItem) {
  const selectedItem = pendingBorrowItem;
  pendingBorrowItem = null;

  showReview(selectedItem, email);
}


    } catch (error) {
      status.textContent = '인증 실패: ' + error.message;
    
} finally {
  button.disabled = false;
  button.textContent = '인증번호 확인';
}

  });


  const inventory = document.querySelector('#inventory');
  const { data, error } = await supabase.rpc('get_public_inventory');
  if (error) {
    console.error(error);
    
inventory.textContent = '오류 원인: ' + error.message;

    return;
  }

  itemsCache = data || [];
  inventory.replaceChildren();
  if (itemsCache.length === 0) {
    inventory.textContent = '등록된 물품이 없습니다.';
    return;
  }

  
itemsCache.forEach(item => {
  const available = Number(item.available_quantity) || 0;
  const total = Number(item.total_quantity);
  const hasTotal = Number.isFinite(total) && total > 0;
  const canBorrow = available > 0;

  const icons = {
    '우산': '☂️',
    '보조배터리': '🔋',
    '노트북 충전기': '💻',
    '핸드폰 충전기': '🔌',
    '휴대폰 충전기': '🔌',
    '계산기': '🧮',
    '독서대': '📚'
  };

  const card = document.createElement('div');
  card.className = 'inventory-row';
  card.dataset.icon = icons[item.item_name.trim()] || '📦';

  const name = document.createElement('strong');
  name.className = 'item-name';
  name.textContent = item.item_name;

  const count = document.createElement('span');
  count.className = 'item-count';
  count.textContent = hasTotal
    ? `남은 수량 ${available} / ${total}`
    : `남은 수량 ${available}개`;

  card.append(name, count);

  // 전체 수량이 제공되는 경우에만 재고 막대를 표시
  if (hasTotal) {
    const track = document.createElement('div');
    track.className = 'stock-track';

    const fill = document.createElement('div');
    fill.className = 'stock-fill';
    fill.style.width =
      `${Math.min(100, Math.max(0, available / total * 100))}%`;

    track.appendChild(fill);
    card.appendChild(track);
  }

  const button = document.createElement('button');
  button.className = 'rent-item-btn';
  button.textContent = canBorrow ? '대여하기' : '대여 불가';
  button.disabled = !canBorrow;

  button.addEventListener('click', async () => {
    button.disabled = true;

    try {
      const { data, error } = await supabase.auth.getUser();
      const user = data?.user;

      const verified =
        !error &&
        user?.email_confirmed_at &&
        /^[^\s@]+@hufs\.ac\.kr$/i.test(user.email || '');

      if (!verified) {
        pendingBorrowItem = item;

        const authSection =
          document.querySelector('#studentAuth');

        authSection.style.display = 'block';
        authSection.scrollIntoView({
          behavior: 'smooth',
          block: 'start'
        });

        return;
      }

      showReview(item, user.email.toLowerCase());

    } catch (error) {
      alert('로그인 확인 실패: ' + error.message);

    } finally {
      if (button.isConnected) {
        button.disabled = !canBorrow;
      }
    }
  });

  card.appendChild(button);
  inventory.appendChild(card);
});


  const borrowBtn = document.querySelector('#borrowBtn');
  borrowBtn.disabled = !itemsCache.some(item => item.available_quantity > 0);
  borrowBtn.addEventListener('click', showBorrowOptions);
}

function showBorrowOptions() {
  app.innerHTML = `
    <main>
      <h2>대여할 물품을 선택하세요</h2>
      <div id="borrowOptions"></div>
      <button class="secondary" id="backBtn">돌아가기</button>
    </main>
  `;
  const options = document.querySelector('#borrowOptions');
  itemsCache.forEach(item => {
    const button = document.createElement('button');
    button.textContent = item.available_quantity > 0
      ? `${item.item_name} · ${item.available_quantity}개 남음`
      : `${item.item_name} · 대여 불가`;
    button.disabled = item.available_quantity <= 0;
    
button.addEventListener('click', async () => {
  const { data, error } = await supabase.auth.getUser();
  const user = data?.user;

  if (
    error ||
    !user?.email_confirmed_at ||
    !/^[^\s@]+@hufs\.ac\.kr$/i.test(user.email || '')

  ) {

pendingBorrowItem = item; 
await showItems();

const authSection = document.querySelector('#studentAuth');
authSection.style.display = 'block';
authSection.scrollIntoView({
  behavior: 'smooth',
  block: 'start'
});

return;

  }

  showReview(item, user.email.toLowerCase());
});

    options.appendChild(button);
  });
  document.querySelector('#backBtn').addEventListener('click', showItems);
}

function showEmailForm(item) {
  app.innerHTML = `
    <main>
      <h2>학교 이메일 입력 · 시연용</h2>
      <p id="chosenItem"></p>
      <p>학교 이메일 인증을 완료한 후 본인 이메일을 입력해 주세요.</p>
      <form id="emailForm" class="email-form">
        
<input
id="studentEmail"
type="email"
placeholder="example@hufs.ac.kr"
required
/>

        <p id="emailError" class="error"></p>
        <button type="submit">다음</button>
      </form>
      <button class="secondary" id="backBtn">돌아가기</button>
    </main>
  `;
  document.querySelector('#chosenItem').textContent = `선택한 물품: ${item.item_name}`;
  document.querySelector('#emailForm').addEventListener('submit', event => {
    event.preventDefault();
    const email = document.querySelector('#studentEmail').value.trim().toLowerCase();
    const error = document.querySelector('#emailError');
    if (!/^[^\s@]+@hufs\.ac\.kr$/.test(email)) {
      error.textContent = '@hufs.ac.kr로 끝나는 학교 이메일을 입력해 주세요.';
      return;
    }
    if (email !== DEMO_EMAIL) {
      error.textContent = '시연용 가상 이메일만 사용할 수 있습니다.';
      return;
    }
    showReview(item, email);
  });
  document.querySelector('#backBtn').addEventListener('click', showBorrowOptions);
}

function showReview(item, email) {
  app.innerHTML = `
    <main>
      <h2>신청 내용 확인</h2>
      <p id="reviewItem"></p>
      <p id="reviewEmail"></p>
      <form id="reviewForm" class="email-form">
        <button id="confirmBtn" type="submit">신청 저장하기</button>
      </form>
      <p id="requestError" class="error"></p>
      <button class="secondary" id="backBtn">돌아가기</button>
    </main>
  `;
  document.querySelector('#reviewItem').textContent = `물품: ${item.item_name}`;
  document.querySelector('#reviewEmail').textContent = `이메일: ${email}`;

  document.querySelector('#reviewForm').addEventListener('submit', async event => {
    event.preventDefault();
    const button = document.querySelector('#confirmBtn');
    const errorBox = document.querySelector('#requestError');
    button.disabled = true;
    button.textContent = '저장 중...';
    errorBox.textContent = '';
    try {
      
// A user who authenticated in demo mode may not yet have a live profile.
await callApi({ action: 'auth_check' });
await callApi({
  action: 'request',
  itemName: item.item_name,
  email
});

      showComplete();
    } catch (error) {
      errorBox.textContent = error.message;
      button.disabled = false;
      button.textContent = '신청 저장하기';
    }
  });
  
document.querySelector('#backBtn').addEventListener('click', showItems);

}


function showComplete() {
  app.innerHTML = `
    <main class="complete-page">
      <section class="complete-card">
        <h2>대여 신청 저장 완료!</h2>

        <div class="complete-status">
          현재 상태: 승인 대기
        </div>

        <p class="complete-desc">
          관리자가 승인하면 재고가 차감됩니다.
        </p>

        <button id="homeBtn">처음으로</button>
      </section>
    </main>
  `;

  document.querySelector('#homeBtn')
    .addEventListener('click', showIntro);
}


function showAdminLogin() {
  app.innerHTML = `
    <main>
      <h2>관리자 로그인</h2>
      <form id="adminForm" class="email-form">
        
        <input id="adminCode" type="password" placeholder="관리자 코드" required autocomplete="off" />
        <button type="submit">신청 목록 보기</button>
      </form>
      <button class="secondary" id="backBtn">돌아가기</button>
    </main>
  `;
  document.querySelector('#adminForm').addEventListener('submit', event => {
    event.preventDefault();
    
adminAuth = {
  adminCode: document.querySelector('#adminCode').value
};

    showAdmin();
  });
  document.querySelector('#backBtn').addEventListener('click', showItems);
}

async function showAdmin() {
  if (!adminAuth) return showAdminLogin();
  app.innerHTML = `
    <main>
      <h2>대여 신청 관리</h2>

      <div id="adminTabs">
      <button id="loansTab">대여 관리</button>
      <button id="stockTab">재고 관리</button>
      <button id="itemsTab">대여 물품 설정</button>
    </div>

      <div id="adminSummary"></div>
<section id="inventoryManager">
<h3>물품 재고 관리</h3>
<div id="adminItems">물품 목록 불러오는 중...</div>
</section>
<section id="itemSettings" style="display: none;">
  <h3>대여 물품 설정</h3>

  <h4>신규 물품 등록</h4>

  <div class="item-add-form">
  <input
    id="newItemName"
    type="text"
    placeholder="물품명"
  />

  <input
    id="newItemQuantity"
    type="number"
    min="1"
    placeholder="수량"
  />

  <button id="addItemBtn">+ 추가</button>
</div>

  <p id="itemSettingsError" class="error"></p>

  <hr />

  <h4>등록된 대여 물품</h4>
  <div id="itemSettingsContent"></div>
</section>


<select id="statusFilter">
<option value="all">전체 보기</option>
<option value="pending" selected>승인 대기</option>
<option value="borrowed">대여 중</option>
<option value="returned">반납 완료</option>
<option value="overdue">연체만 보기</option>
<option value="rejected">신청 거절</option>
</select>

<input
  id="loanSearch"
  type="search"
  placeholder="물품명 또는 학생 이메일 검색"
  autocomplete="off"
/>

      <div id="loanList">불러오는 중...</div>
      <p id="adminError" class="error"></p>
      <button class="secondary" id="refreshBtn">목록 새로고침</button>
      <button class="secondary" id="logoutBtn">나가기</button>
    </main>
  `;

  function switchAdminTab(tab) {
    const loans = tab === 'loans';
    const stock = tab === 'stock';
    const items = tab === 'items';
  
    document.querySelector('#loansTab')
      .classList.toggle('active', loans);
  
    document.querySelector('#stockTab')
      .classList.toggle('active', stock);
  
    document.querySelector('#itemsTab')
      .classList.toggle('active', items);
  
    document.querySelector('#inventoryManager').style.display =
      stock ? '' : 'none';
  
    document.querySelector('#itemSettings').style.display =
      items ? '' : 'none';
  
    ['adminSummary', 'statusFilter', 'loanList',
     'refreshBtn', 'adminError', 'loanSearch']
      .forEach(id => {
        document.getElementById(id).style.display =
          loans ? '' : 'none';
      });
  }

document.querySelector('#loansTab')
  .addEventListener('click', () => switchAdminTab('loans'));
  document.querySelector('#itemsTab')
  .addEventListener('click', () => switchAdminTab('items'));

document.querySelector('#stockTab')
  .addEventListener('click', () => switchAdminTab('stock'));

switchAdminTab('loans');

  document.querySelector('#refreshBtn').addEventListener('click', showAdmin);
  document.querySelector('#logoutBtn').addEventListener('click', () => {
    adminAuth = null;
    showItems();
  });

  const list = document.querySelector('#loanList');

  function filterLoans() {
    const selected = document.querySelector('#statusFilter').value;
    const keyword = document.querySelector('#loanSearch')
      .value.trim().toLowerCase();
  
    list.querySelectorAll('.loan-card').forEach(card => {
      const statusMatch =
        selected === 'all' ||
        (selected === 'overdue'
          ? card.dataset.overdue === 'true'
          : card.dataset.status === selected);
  
      const searchMatch = card.textContent
        .toLowerCase().includes(keyword);
  
      card.hidden = !(statusMatch && searchMatch);
    });

  let notice = list.querySelector('#searchEmpty');

  if (!notice) {
    notice = document.createElement('p');
    notice.id = 'searchEmpty';
    notice.textContent = '해당하는 대여 내역이 없습니다.';
    list.appendChild(notice);
  }

  const cards = [...list.querySelectorAll('.loan-card')];

  notice.hidden =
    cards.length === 0 || cards.some(card => !card.hidden);

  }
  
  document.querySelector('#statusFilter')
    .addEventListener('change', filterLoans);
  
  document.querySelector('#loanSearch')
    .addEventListener('input', filterLoans);
  

  try {
    const response = await callApi({ action: 'list', ...adminAuth });
    const loans = response.loans || [];

const adminItems = document.querySelector('#adminItems');
adminItems.replaceChildren();

const addItemBtn = document.querySelector('#addItemBtn');
const itemSettingsError = document.querySelector('#itemSettingsError');

addItemBtn.onclick = async () => {
  const itemName = document
    .querySelector('#newItemName').value.trim();

  const quantity = Number(
    document.querySelector('#newItemQuantity').value
  );

  itemSettingsError.textContent = '';

  if (!itemName || !Number.isSafeInteger(quantity) || quantity < 1) {
    itemSettingsError.textContent =
      '물품명과 1 이상의 정수 수량을 입력해 주세요.';
    return;
  }

  addItemBtn.disabled = true;

  try {
    await callApi({
      action: 'add_item',
      itemName: itemName,
      totalQuantity: quantity,
      ...adminAuth
    });

    alert('물품이 등록되었습니다.');
    await showAdmin();
    document.querySelector('#itemsTab').click();

  } catch (error) {
    itemSettingsError.textContent = error.message;
  } finally {
    addItemBtn.disabled = false;
  }
};
const settingsList =
  document.querySelector('#itemSettingsContent');

settingsList.replaceChildren();
const activeList = document.createElement('div');

const inactiveDetails = document.createElement('details');
inactiveDetails.className = 'inactive-items';

const inactiveTitle = document.createElement('summary');
const inactiveCount = (response.items || [])
  .filter(item => !item.is_active).length;

inactiveTitle.textContent = `제외된 물품 (${inactiveCount})`;

const inactiveList = document.createElement('div');

inactiveDetails.append(inactiveTitle, inactiveList);
settingsList.append(activeList, inactiveDetails);

(response.items || []).forEach(item => {
  const row = document.createElement('div');
  row.className = 'inventory-edit-row';

  const name = document.createElement('p');
  name.textContent = item.item_name;

  const toggleBtn = document.createElement('button');

  toggleBtn.textContent =
    item.is_active ? '품목 제외' : '품목 복구';

  toggleBtn.className = 'secondary';

  toggleBtn.onclick = async () => {
    const nextActive = !item.is_active;

    if (!confirm(
      `${item.item_name}을(를) ${nextActive ? '복구' : '제외'}하시겠습니까?`
    )) return;

    toggleBtn.disabled = true;

    try {
      await callApi({
        action: 'set_item_active',
        itemId: item.item_id,
        isActive: nextActive,
        ...adminAuth
      });

      await showAdmin();
      document.querySelector('#itemsTab').click();

    } catch (error) {
      alert(error.message);
      toggleBtn.disabled = false;
    }
  };

  row.append(name, toggleBtn);
  if (item.is_active) {
    activeList.appendChild(row);
  } else {
    inactiveList.appendChild(row);
  }
});
(response.items || []).forEach(item => {
  const row = document.createElement('div');
  row.className = 'inventory-edit-row';

  const name = document.createElement('p');
  name.textContent = `${item.item_name} · 현재 ${item.total_quantity}개`;

  const input = document.createElement('input');
  input.type = 'number';
  input.min = '0';
  input.step = '1';
  input.value = item.total_quantity;

  const saveBtn = document.createElement('button');
  saveBtn.textContent = '수량 변경';

  saveBtn.addEventListener('click', async () => {
    const quantity = Number(input.value);

    if (
      input.value.trim() === '' ||
      !Number.isSafeInteger(quantity) ||
      quantity < 0
    ) {
      alert('0 이상의 정수를 입력해 주세요.');
      return;
    }

    saveBtn.disabled = true;

    try {
      await callApi({
        action: 'update_quantity',
        itemId: item.item_id,
        totalQuantity: quantity,
        ...adminAuth
      });

      await showAdmin();
    } catch (error) {
      alert(error.message);
      saveBtn.disabled = false;
    }
  });

  row.append(name, input, saveBtn);
  adminItems.appendChild(row);
});



const pending = loans.filter(
  loan => loan.status === 'pending'
).length;

const borrowed = loans.filter(
  loan => ['borrowed', 'return_requested'].includes(loan.status)
).length;

const returned = loans.filter(
  loan => loan.status === 'returned'
).length;



const overdueCount = loans.filter(loan => {
  const due = getLoanDueDate(loan);

  return loan.status === 'borrowed'
    && due !== null
    && !Number.isNaN(due.getTime())
    && Date.now() > due.getTime();
}).length;



document.querySelector('#adminSummary').innerHTML = `
  <div class="summary-card">
    <span>승인 대기</span><strong>${pending}건</strong>
  </div>
  <div class="summary-card">
    <span>대여 중</span><strong>${borrowed}건</strong>
  </div>
  <div class="summary-card">
    <span>반납 완료</span><strong>${returned}건</strong>
  </div>
`;

document.querySelector('#adminSummary').insertAdjacentHTML(
  'beforeend',
  `<div class="summary-card">
    <span>연체</span>
    <strong>${overdueCount}건</strong>
  </div>`
);


    list.replaceChildren();
    if (loans.length === 0) {
      list.textContent = '신청 내역이 없습니다.';
      return;
    }
    const priority = {
      pending: 0,
      borrowed: 1,
      return_requested: 2,
      returned: 3,
      rejected: 4,
      cancelled: 5
    };
    
    loans.sort((a, b) =>
      (priority[a.status] ?? 99) -
      (priority[b.status] ?? 99)
    );
    loans.forEach(loan => {
      const card = document.createElement('div');
      card.className = 'loan-card';
      card.dataset.status = loan.status;
      const itemName = Array.isArray(loan.items)
        ? loan.items[0]?.item_name : loan.items?.item_name;
      const email = Array.isArray(loan.users)
        ? loan.users[0]?.email : loan.users?.email;

      const title = document.createElement('strong');
      
title.textContent = itemName || '물품';

const status = document.createElement('span');
status.className = `loan-status status-${loan.status}`;
status.textContent = labels[loan.status] || loan.status;

      const detail = document.createElement('p');
      detail.textContent = email || '이메일 없음';
      
const time = document.createElement('p');

time.textContent = loan.requested_at
  ? '신청 시각: ' + new Date(loan.requested_at).toLocaleString('ko-KR', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    })
  : '신청 시각 없음';

  card.append(title, status, detail, time);

  if (loan.status === 'returned' && loan.due_at) {
    const dueInfo = document.createElement('p');
  
    dueInfo.textContent = '반납 기한: ' +
      new Date(loan.due_at).toLocaleString('ko-KR', {
        timeZone: 'Asia/Seoul',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
  
    card.appendChild(dueInfo);
  }
  
  
if (loan.status === 'returned' && loan.returned_at) {
  const actual = new Date(loan.returned_at);

  const returnTime = document.createElement('p');
  returnTime.textContent = '실제 반납: ' +
    actual.toLocaleString('ko-KR', {
      timeZone: 'Asia/Seoul'
    });
  returnTime.className = 'return-time';
  card.appendChild(returnTime);

  const result = document.createElement('p');

  if (!loan.due_at) {
    result.textContent = '반납 기한 기록 없음';
    result.style.color = '#64748b';
  } else {
    const late = actual > new Date(loan.due_at);

    result.textContent = late
      ? '🔴 연체 반납'
      : '🟢 정상 반납';

    result.style.color = late ? '#dc2626' : '#15803d';
  }

  result.style.fontWeight = '600';
  card.appendChild(result);
}
   
if (loan.status === 'borrowed' && loan.approved_at) {
  const due = getLoanDueDate(loan);
  const overdue = Date.now() > due.getTime();
  card.dataset.overdue = overdue ? 'true' : 'false';
  const dueText = document.createElement('p');

  const formatted = due.toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  dueText.textContent = overdue
    ? `🔴 연체 · 반납 기한: ${formatted}`
    : `반납 기한: ${formatted}`;

  dueText.className = overdue ? 'overdue-text' : '';
  card.appendChild(dueText);
}



      const action = loan.status === 'pending' ? 'approve'
        : ['borrowed', 'return_requested'].includes(loan.status) ? 'return' : null;
      if (action) {
        const button = document.createElement('button');
        button.textContent = action === 'approve' ? '대여 승인' : '반납 확정';
        button.addEventListener('click', async () => {
          button.disabled = true;
          try {
            await callApi({ action, loanId: loan.loan_id, ...adminAuth });
            await showAdmin();
          } catch (error) {
            document.querySelector('#adminError').textContent = error.message;
            button.disabled = false;
          }
        });
        card.appendChild(button);
      }

if (loan.status === 'pending') {
  const rejectBtn = document.createElement('button');
  rejectBtn.textContent = '신청 거절';
  rejectBtn.className = 'secondary';

  rejectBtn.addEventListener('click', async () => {
    if (!confirm('이 대여 신청을 거절할까요?')) return;

    rejectBtn.disabled = true;

    try {
      await callApi({
        action: 'reject',
        loanId: loan.loan_id,
        ...adminAuth
      });

      await showAdmin();
    } catch (error) {
      document.querySelector('#adminError').textContent = error.message;
      rejectBtn.disabled = false;
    }
  });

  card.appendChild(rejectBtn);
}

      list.appendChild(card);
    });
    filterLoans();
  } catch (error) {
    list.textContent = '관리자 목록을 불러오지 못했습니다.';
    document.querySelector('#adminError').textContent = error.message;
  }
}

showIntro();

/* ==========================================================================
   Khu Vườn Học Tập (Study Garden) - Logic ứng dụng & Vẽ cây SVG
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEY = 'study_garden_goals_v1';

  // Thông tin các loài cây và tên giai đoạn phát triển
  const PLANT_SPECIES = {
    sunflower: {
      id: 'sunflower',
      name: 'Hướng dương',
      emoji: '🌻',
      caption: 'Hoa hướng dương rực rỡ vươn mình đón nắng mỗi ngày.'
    },
    tomato: {
      id: 'tomato',
      name: 'Cà chua',
      emoji: '🍅',
      caption: 'Cây cà chua chăm chỉ ra hoa vàng và kết những quả đỏ mọng.'
    },
    cherry: {
      id: 'cherry',
      name: 'Anh đào',
      emoji: '🌸',
      caption: 'Cây anh đào nở hoa hồng dịu dàng rồi đơm trái chín ngọt.'
    }
  };

  const STAGE_NAMES = [
    'Hạt giống',
    'Nảy mầm',
    'Cây non',
    'Cây đang lớn',
    'Cây trưởng thành',
    'Ra hoa & kết trái'
  ];

  // Trạng thái giao diện hiện tại
  const state = {
    goals: [],
    activeView: 'garden',
    filter: 'all',
    selectedGoalId: null,
    calendarMonth: null, // { year, monthIndex }
    splashingGoalId: null
  };

  /* ------------------------------------------------------------------------
     1. Tiện ích ngày tháng (theo giờ địa phương YYYY-MM-DD)
     ------------------------------------------------------------------------ */

  function toDateStr(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getTodayStr() {
    return toDateStr(new Date());
  }

  function parseDateStr(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(dateStr, days) {
    const dt = parseDateStr(dateStr);
    dt.setDate(dt.getDate() + days);
    return toDateStr(dt);
  }

  // Tính hiệu số ngày chính xác giữa 2 chuỗi YYYY-MM-DD (không bị lệch múi giờ DST)
  function diffDays(fromStr, toStr) {
    const [y1, m1, d1] = fromStr.split('-').map(Number);
    const [y2, m2, d2] = toStr.split('-').map(Number);
    const utc1 = Date.UTC(y1, m1 - 1, d1);
    const utc2 = Date.UTC(y2, m2 - 1, d2);
    return Math.round((utc2 - utc1) / 86400000);
  }

  function formatDateVi(dateStr) {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-');
    return `${d}/${m}/${y}`;
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function generateId() {
    return `goal_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  /* ------------------------------------------------------------------------
     2. Lưu trữ localStorage & Tính toán trạng thái mục tiêu
     ------------------------------------------------------------------------ */

  function loadGoals() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveGoals() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.goals));
  }

  // Tính giai đoạn 1..6 dựa trên progress = số ngày đã check-in / tổng số ngày
  function getStageFromProgress(progress) {
    if (progress <= 0) return 1;
    if (progress < 0.25) return 2;
    if (progress < 0.5) return 3;
    if (progress < 0.75) return 4;
    if (progress < 1) return 5;
    return 6;
  }

  // Đánh giá toàn bộ thông tin dẫn xuất của một mục tiêu tại ngày hôm nay
  function evaluateGoal(goal, today = getTodayStr()) {
    const checkIns = [...new Set(goal.checkIns || [])].sort();
    const checkedCount = checkIns.length;
    const targetDays = Math.max(1, Number(goal.targetDays) || 1);
    const progress = Math.min(1, checkedCount / targetDays);
    const percent = Math.round(progress * 100);

    const isCompleted = goal.status === 'completed' || checkedCount >= targetDays;
    const isPastDeadline = diffDays(goal.deadlineDate, today) > 0;
    const status = isCompleted ? 'completed' : (isPastDeadline ? 'wilted' : 'active');

    const wateredToday = checkIns.includes(today);
    const daysRemaining = isCompleted ? 0 : diffDays(today, goal.deadlineDate) + 1;
    const overdueDays = status === 'wilted' ? diffDays(goal.deadlineDate, today) : 0;

    // Cây khát nước nếu đang trồng, hôm nay chưa tưới và đã bỏ lỡ ít nhất 1 ngày trọn vẹn
    let isThirsty = false;
    if (status === 'active' && !wateredToday) {
      if (checkIns.length > 0) {
        const lastCheckIn = checkIns[checkIns.length - 1];
        if (diffDays(lastCheckIn, today) >= 2) {
          isThirsty = true;
        }
      } else if (diffDays(goal.startDate, today) >= 1) {
        isThirsty = true;
      }
    }

    const stage = getStageFromProgress(progress);
    const stageName = STAGE_NAMES[stage - 1];
    const plantStreak = computeGoalStreak(checkIns, today);

    return {
      checkIns,
      checkedCount,
      targetDays,
      progress,
      percent,
      status,
      wateredToday,
      daysRemaining,
      overdueDays,
      isThirsty,
      stage,
      stageName,
      plantStreak
    };
  }

  // Tính chuỗi ngày liên tiếp cho 1 cây (tính từ hôm nay hoặc hôm qua nếu hôm nay chưa tưới)
  function computeGoalStreak(sortedCheckIns, today = getTodayStr()) {
    if (!sortedCheckIns.length) return 0;
    const set = new Set(sortedCheckIns);
    let cursor = set.has(today) ? today : addDays(today, -1);
    let streak = 0;
    while (set.has(cursor)) {
      streak += 1;
      cursor = addDays(cursor, -1);
    }
    return streak;
  }

  // Tính chuỗi ngày học liên tiếp toàn khu vườn (chỉ cần tưới ít nhất 1 cây mỗi ngày)
  function computeGlobalStreak(goals, today = getTodayStr()) {
    const allDates = new Set();
    goals.forEach((g) => {
      (g.checkIns || []).forEach((d) => allDates.add(d));
    });
    if (!allDates.size) return 0;

    let cursor = allDates.has(today) ? today : addDays(today, -1);
    let streak = 0;
    while (allDates.has(cursor)) {
      streak += 1;
      cursor = addDays(cursor, -1);
    }
    return streak;
  }

  // Đồng bộ trạng thái khi mở ứng dụng (chuyển sang héo nếu quá hạn)
  function syncGoalStatuses() {
    const today = getTodayStr();
    let changed = false;

    state.goals.forEach((goal) => {
      const info = evaluateGoal(goal, today);
      if (goal.status !== info.status) {
        goal.status = info.status;
        if (info.status === 'wilted') {
          goal.history = goal.history || [];
          const alreadyLogged = goal.history.some(
            (h) => h.type === 'wilted' && h.date === goal.deadlineDate
          );
          if (!alreadyLogged) {
            goal.history.push({
              date: today,
              type: 'wilted',
              text: 'Hạn chót đã qua — cây bị héo'
            });
          }
        }
        changed = true;
      }
    });

    if (changed) {
      saveGoals();
    }
  }

  /* ------------------------------------------------------------------------
     3. Vẽ cây SVG inline (6 giai đoạn + trạng thái héo / khát cho 3 loài cây)
     ------------------------------------------------------------------------ */

  function renderPlantSvg(plantType, stage, options = {}) {
    const { wilted = false, thirsty = false, completed = false } = options;

    // Màu sắc thay đổi dịu/xỉn đi khi cây bị héo
    const leafMain = wilted ? '#9c8f68' : '#3fb96b';
    const leafDark = wilted ? '#7d7152' : '#2a9250';
    const leafLight = wilted ? '#b8ac86' : '#73db95';
    const stemColor = wilted ? '#8a7456' : '#359c57';

    // Phần chậu đất chung dễ thương
    const potFace = wilted
      ? `
        <circle cx="88" cy="144" r="2.2" fill="#5e3b2c" />
        <circle cx="112" cy="144" r="2.2" fill="#5e3b2c" />
        <path d="M93 153 Q100 148 107 153" stroke="#5e3b2c" stroke-width="2.2" fill="none" stroke-linecap="round" />
      `
      : thirsty
      ? `
        <circle cx="88" cy="144" r="2.3" fill="#5e3b2c" />
        <circle cx="112" cy="144" r="2.3" fill="#5e3b2c" />
        <ellipse cx="100" cy="152" rx="3.2" ry="2.2" fill="#5e3b2c" />
        <path d="M124 134 Q127 139 124 142 Q121 139 124 134 Z" fill="#56b8ff" />
      `
      : `
        <circle cx="88" cy="144" r="2.4" fill="#5e3b2c" />
        <circle cx="112" cy="144" r="2.4" fill="#5e3b2c" />
        <ellipse cx="82" cy="148" rx="3.8" ry="2" fill="#f79d92" opacity="0.7" />
        <ellipse cx="118" cy="148" rx="3.8" ry="2" fill="#f79d92" opacity="0.7" />
        <path d="M93 149 Q100 155 107 149" stroke="#5e3b2c" stroke-width="2.2" fill="none" stroke-linecap="round" />
      `;

    const potMarkup = `
      <!-- Bóng dưới chậu -->
      <ellipse cx="100" cy="176" rx="44" ry="8" fill="#d9eadc" opacity="0.7" />
      <!-- Thân chậu -->
      <path d="M68 128 L132 128 L123 172 Q122 176 116 176 L84 176 Q78 176 77 172 Z" fill="#ea8c5c" stroke="#c86b3e" stroke-width="2" />
      <!-- Miệng chậu -->
      <rect x="62" y="118" width="76" height="14" rx="6" fill="#f3a276" stroke="#c86b3e" stroke-width="2" />
      <!-- Đất trong chậu -->
      <ellipse cx="100" cy="120" rx="32" ry="7" fill="${wilted ? '#7c6756' : '#7b5338'}" />
      <circle cx="85" cy="120" r="2" fill="#5d3d28" opacity="0.5" />
      <circle cx="114" cy="121" r="1.8" fill="#5d3d28" opacity="0.5" />
      ${potFace}
    `;

    let plantMarkup = '';
    if (wilted) {
      plantMarkup = renderWiltedPlant(plantType, stemColor, leafMain, leafDark);
    } else if (plantType === 'sunflower') {
      plantMarkup = renderSunflowerStage(stage, stemColor, leafMain, leafDark, leafLight);
    } else if (plantType === 'tomato') {
      plantMarkup = renderTomatoStage(stage, stemColor, leafMain, leafDark, leafLight);
    } else {
      plantMarkup = renderCherryStage(stage, stemColor, leafMain, leafDark, leafLight);
    }

    const sparkles = completed && !wilted
      ? `
        <g class="svg-sparkles">
          <path d="M36 42 L39 48 L45 51 L39 54 L36 60 L33 54 L27 51 L33 48 Z" fill="#ffd54f" />
          <path d="M162 34 L164 39 L169 41 L164 43 L162 48 L160 43 L155 41 L160 39 Z" fill="#ff8fb1" />
          <circle cx="48" cy="86" r="3" fill="#7be3a2" />
          <circle cx="154" cy="80" r="3" fill="#ffd54f" />
        </g>
      `
      : '';

    const thirstyDrop = thirsty && !wilted
      ? `
        <g>
          <rect x="134" y="20" width="44" height="24" rx="12" fill="#fff4df" stroke="#f0b75e" stroke-width="1.5" />
          <text x="156" y="36" text-anchor="middle" font-size="13" font-weight="700" fill="#b45d05">💧?</text>
        </g>
      `
      : '';

    return `
      <svg viewBox="0 0 200 190" role="img" aria-label="${escapeHtml(PLANT_SPECIES[plantType].name)} - ${escapeHtml(wilted ? 'Bị héo' : STAGE_NAMES[stage - 1])}">
        ${sparkles}
        ${thirstyDrop}
        ${potMarkup}
        ${plantMarkup}
      </svg>
    `;
  }

  function renderWiltedPlant(plantType, stemColor, leafMain, leafDark) {
    const fallenColor = plantType === 'sunflower' ? '#c8a656' : plantType === 'cherry' ? '#c799a5' : '#b88b76';
    return `
      <!-- Thân rũ xuống buồn bã -->
      <path d="M100 120 Q96 86 116 74 Q134 65 142 82" stroke="${stemColor}" stroke-width="5.5" fill="none" stroke-linecap="round" />
      <!-- Lá héo rũ -->
      <path d="M102 98 Q82 96 76 112 Q92 114 102 98 Z" fill="${leafMain}" stroke="${leafDark}" stroke-width="1.4" />
      <path d="M114 82 Q122 98 112 108 Q103 97 114 82 Z" fill="${leafMain}" stroke="${leafDark}" stroke-width="1.4" />
      <!-- Ngọn / nụ gục xuống -->
      <ellipse cx="144" cy="86" rx="10" ry="7" transform="rotate(28 144 86)" fill="${fallenColor}" stroke="${leafDark}" stroke-width="1.5" />
      <!-- Lá khô rơi -->
      <path d="M72 122 Q82 117 85 123 Q77 127 72 122 Z" fill="#b9936c" />
    `;
  }

  function renderSunflowerStage(stage, stem, leaf, leafDark, leafLight) {
    if (stage === 1) {
      return `
        <ellipse cx="100" cy="116" rx="7" ry="10" transform="rotate(-14 100 116)" fill="#594a42" stroke="#3d312b" stroke-width="1.5" />
        <path d="M98 108 L100 123 M102 110 L103 122" stroke="#e9dec8" stroke-width="1.5" stroke-linecap="round" />
      `;
    }
    if (stage === 2) {
      return `
        <path d="M100 120 Q100 102 100 94" stroke="${stem}" stroke-width="4.5" fill="none" stroke-linecap="round" />
        <path d="M100 96 Q84 82 82 95 Q84 104 100 96 Z" fill="${leafLight}" stroke="${leafDark}" stroke-width="1.5" />
        <path d="M100 96 Q116 82 118 95 Q116 104 100 96 Z" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
      `;
    }
    if (stage === 3) {
      return `
        <path d="M100 120 Q98 92 100 72" stroke="${stem}" stroke-width="5.5" fill="none" stroke-linecap="round" />
        <path d="M100 104 Q76 92 74 106 Q82 116 100 104 Z" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
        <path d="M100 96 Q124 84 126 98 Q118 108 100 96 Z" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
        <path d="M100 76 Q86 58 84 72 Q88 84 100 76 Z" fill="${leafLight}" stroke="${leafDark}" stroke-width="1.5" />
        <path d="M100 76 Q114 58 116 72 Q112 84 100 76 Z" fill="${leafLight}" stroke="${leafDark}" stroke-width="1.5" />
      `;
    }
    if (stage === 4) {
      return `
        <path d="M100 120 Q97 86 100 56" stroke="${stem}" stroke-width="6.5" fill="none" stroke-linecap="round" />
        <path d="M100 105 Q70 90 68 108 Q80 120 100 105 Z" fill="${leaf}" stroke="${leafDark}" stroke-width="1.6" />
        <path d="M100 94 Q130 79 132 97 Q120 109 100 94 Z" fill="${leaf}" stroke="${leafDark}" stroke-width="1.6" />
        <path d="M100 78 Q76 64 76 79 Q86 89 100 78 Z" fill="${leafLight}" stroke="${leafDark}" stroke-width="1.5" />
        <!-- Nụ hoa xanh -->
        <circle cx="100" cy="52" r="11" fill="#46b66b" stroke="${leafDark}" stroke-width="1.8" />
        <path d="M93 45 L100 37 L107 45" fill="#7be09b" stroke="${leafDark}" stroke-width="1.4" />
      `;
    }
    if (stage === 5) {
      return `
        <path d="M100 120 Q96 84 100 50" stroke="${stem}" stroke-width="7" fill="none" stroke-linecap="round" />
        <path d="M100 106 Q66 90 64 110 Q78 122 100 106 Z" fill="${leaf}" stroke="${leafDark}" stroke-width="1.6" />
        <path d="M100 92 Q134 76 136 96 Q122 108 100 92 Z" fill="${leaf}" stroke="${leafDark}" stroke-width="1.6" />
        <path d="M100 74 Q74 60 72 76 Q84 86 100 74 Z" fill="${leafLight}" stroke="${leafDark}" stroke-width="1.5" />
        <!-- Nụ sắp nở hé cánh vàng -->
        <circle cx="100" cy="46" r="14" fill="#ffc933" stroke="#d99416" stroke-width="1.8" />
        <path d="M86 52 Q100 62 114 52 Q107 40 100 44 Q93 40 86 52 Z" fill="#45b368" stroke="${leafDark}" stroke-width="1.6" />
      `;
    }
    // Giai đoạn 6: Hướng dương nở rộ rực rỡ + hạt & hoa nhỏ
    const petals = Array.from({ length: 12 }, (_, i) => {
      const angle = i * 30;
      return `<ellipse cx="100" cy="24" rx="7.5" ry="16" fill="#ffca28" stroke="#e59a0e" stroke-width="1.3" transform="rotate(${angle} 100 48)" />`;
    }).join('');
    return `
      <path d="M100 120 Q96 86 100 52" stroke="${stem}" stroke-width="7.5" fill="none" stroke-linecap="round" />
      <path d="M100 106 Q64 88 62 110 Q78 124 100 106 Z" fill="${leaf}" stroke="${leafDark}" stroke-width="1.6" />
      <path d="M100 92 Q136 74 138 96 Q122 110 100 92 Z" fill="${leaf}" stroke="${leafDark}" stroke-width="1.6" />
      <!-- Bông hoa hướng dương -->
      <g>
        ${petals}
        <circle cx="100" cy="48" r="17" fill="#7c4b27" stroke="#5a3419" stroke-width="2" />
        <circle cx="94" cy="46" r="2" fill="#ffdf9e" />
        <circle cx="106" cy="46" r="2" fill="#ffdf9e" />
        <path d="M95 52 Q100 56 105 52" stroke="#ffdf9e" stroke-width="2" fill="none" stroke-linecap="round" />
      </g>
    `;
  }

  function renderTomatoStage(stage, stem, leaf, leafDark, leafLight) {
    if (stage === 1) {
      return `
        <ellipse cx="100" cy="116" rx="6" ry="8" transform="rotate(15 100 116)" fill="#f3d078" stroke="#b58d35" stroke-width="1.5" />
      `;
    }
    if (stage === 2) {
      return `
        <path d="M100 120 L100 94" stroke="${stem}" stroke-width="4.5" stroke-linecap="round" />
        <path d="M100 96 Q84 85 82 96 Q86 105 100 96 Z" fill="${leafLight}" stroke="${leafDark}" stroke-width="1.5" />
        <path d="M100 96 Q116 85 118 96 Q114 105 100 96 Z" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
      `;
    }
    if (stage === 3) {
      return `
        <path d="M100 120 L100 72" stroke="${stem}" stroke-width="5.5" stroke-linecap="round" />
        <path d="M100 98 L78 86" stroke="${stem}" stroke-width="3.5" stroke-linecap="round" />
        <path d="M100 90 L122 78" stroke="${stem}" stroke-width="3.5" stroke-linecap="round" />
        <circle cx="76" cy="85" r="9" fill="${leaf}" stroke="${leafDark}" stroke-width="1.4" />
        <circle cx="124" cy="77" r="9" fill="${leaf}" stroke="${leafDark}" stroke-width="1.4" />
        <circle cx="100" cy="68" r="10" fill="${leafLight}" stroke="${leafDark}" stroke-width="1.4" />
      `;
    }
    if (stage === 4) {
      return `
        <path d="M100 120 Q97 88 100 54" stroke="${stem}" stroke-width="6" fill="none" stroke-linecap="round" />
        <path d="M100 98 L72 82 M100 84 L128 70" stroke="${stem}" stroke-width="4" stroke-linecap="round" />
        <circle cx="72" cy="82" r="12" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
        <circle cx="128" cy="70" r="12" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
        <circle cx="100" cy="54" r="14" fill="${leafLight}" stroke="${leafDark}" stroke-width="1.5" />
        <!-- Hoa vàng nhỏ -->
        <circle cx="78" cy="74" r="4.5" fill="#ffe047" stroke="#d49e15" stroke-width="1.2" />
        <circle cx="122" cy="63" r="4.5" fill="#ffe047" stroke="#d49e15" stroke-width="1.2" />
      `;
    }
    if (stage === 5) {
      return `
        <path d="M100 120 Q97 86 100 48" stroke="${stem}" stroke-width="6.5" fill="none" stroke-linecap="round" />
        <path d="M100 98 L68 80 M100 84 L132 68 M100 66 L76 52" stroke="${stem}" stroke-width="4" stroke-linecap="round" />
        <circle cx="72" cy="80" r="14" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
        <circle cx="128" cy="68" r="14" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
        <circle cx="100" cy="48" r="15" fill="${leafLight}" stroke="${leafDark}" stroke-width="1.5" />
        <circle cx="78" cy="54" r="11" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
        <!-- Quả cà chua xanh non -->
        <circle cx="75" cy="92" r="8" fill="#8ce073" stroke="#4da43b" stroke-width="1.5" />
        <circle cx="124" cy="80" r="8" fill="#8ce073" stroke="#4da43b" stroke-width="1.5" />
        <circle cx="108" cy="54" r="5" fill="#ffe047" stroke="#d49e15" stroke-width="1.2" />
      `;
    }
    // Giai đoạn 6: Cà chua đỏ chín mọng sai trĩu quả
    return `
      <path d="M100 120 Q97 84 100 44" stroke="${stem}" stroke-width="7" fill="none" stroke-linecap="round" />
      <path d="M100 98 L66 78 M100 84 L134 66 M100 64 L74 48" stroke="${stem}" stroke-width="4.5" stroke-linecap="round" />
      <circle cx="72" cy="78" r="16" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
      <circle cx="128" cy="66" r="16" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
      <circle cx="100" cy="44" r="17" fill="${leafLight}" stroke="${leafDark}" stroke-width="1.5" />
      <circle cx="78" cy="50" r="13" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
      <!-- 4 quả cà chua đỏ mọng -->
      <circle cx="72" cy="92" r="10.5" fill="#f14c42" stroke="#b92a22" stroke-width="1.6" />
      <circle cx="69" cy="88" r="2.5" fill="#ff9e98" />
      <circle cx="126" cy="80" r="10.5" fill="#f14c42" stroke="#b92a22" stroke-width="1.6" />
      <circle cx="123" cy="76" r="2.5" fill="#ff9e98" />
      <circle cx="103" cy="58" r="9.5" fill="#f14c42" stroke="#b92a22" stroke-width="1.6" />
      <circle cx="100" cy="54" r="2.2" fill="#ff9e98" />
      <circle cx="80" cy="50" r="8" fill="#f14c42" stroke="#b92a22" stroke-width="1.5" />
      <!-- Hoa nhỏ điểm xuyết -->
      <circle cx="116" cy="48" r="4.5" fill="#ffe047" stroke="#d49e15" stroke-width="1.2" />
    `;
  }

  function renderCherryStage(stage, stem, leaf, leafDark, leafLight) {
    const trunk = '#8b5e3c';
    const trunkDark = '#694328';
    if (stage === 1) {
      return `
        <circle cx="100" cy="116" r="7.5" fill="#c98f65" stroke="#8b5a38" stroke-width="1.6" />
      `;
    }
    if (stage === 2) {
      return `
        <path d="M100 120 Q100 102 100 92" stroke="${stem}" stroke-width="4.5" fill="none" stroke-linecap="round" />
        <path d="M100 94 Q85 83 84 95 Q88 103 100 94 Z" fill="${leafLight}" stroke="${leafDark}" stroke-width="1.5" />
        <path d="M100 94 Q115 83 116 95 Q112 103 100 94 Z" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
      `;
    }
    if (stage === 3) {
      return `
        <path d="M100 120 L100 72" stroke="${trunk}" stroke-width="6" stroke-linecap="round" />
        <path d="M100 94 L80 78" stroke="${trunk}" stroke-width="4" stroke-linecap="round" />
        <path d="M100 86 L120 72" stroke="${trunk}" stroke-width="4" stroke-linecap="round" />
        <ellipse cx="78" cy="75" rx="11" ry="8" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
        <ellipse cx="122" cy="70" rx="11" ry="8" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
        <ellipse cx="100" cy="64" rx="13" ry="10" fill="${leafLight}" stroke="${leafDark}" stroke-width="1.5" />
      `;
    }
    if (stage === 4) {
      return `
        <path d="M100 120 L100 68" stroke="${trunk}" stroke-width="8" stroke-linecap="round" />
        <path d="M100 90 L76 68 M100 84 L124 66" stroke="${trunk}" stroke-width="4.5" stroke-linecap="round" />
        <circle cx="76" cy="66" r="18" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
        <circle cx="124" cy="64" r="18" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
        <circle cx="100" cy="50" r="22" fill="${leafLight}" stroke="${leafDark}" stroke-width="1.5" />
      `;
    }
    if (stage === 5) {
      return `
        <path d="M100 120 L100 66" stroke="${trunk}" stroke-width="9" stroke-linecap="round" />
        <path d="M100 88 L74 64 M100 82 L126 62" stroke="${trunk}" stroke-width="5" stroke-linecap="round" />
        <circle cx="72" cy="64" r="21" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
        <circle cx="128" cy="62" r="21" fill="${leaf}" stroke="${leafDark}" stroke-width="1.5" />
        <circle cx="100" cy="46" r="25" fill="${leafLight}" stroke="${leafDark}" stroke-width="1.5" />
        <!-- Nụ hoa anh đào hồng -->
        <circle cx="80" cy="54" r="5" fill="#ffb3c9" stroke="#e06f93" stroke-width="1.2" />
        <circle cx="118" cy="52" r="5" fill="#ffb3c9" stroke="#e06f93" stroke-width="1.2" />
        <circle cx="100" cy="36" r="5.5" fill="#ffb3c9" stroke="#e06f93" stroke-width="1.2" />
      `;
    }
    // Giai đoạn 6: Cây anh đào rực rỡ hoa hồng & chùm quả đỏ
    return `
      <path d="M100 120 L100 64" stroke="${trunk}" stroke-width="10" stroke-linecap="round" />
      <path d="M100 88 L72 62 M100 82 L128 60" stroke="${trunkDark}" stroke-width="5.5" stroke-linecap="round" />
      <circle cx="70" cy="62" r="23" fill="${leaf}" stroke="${leafDark}" stroke-width="1.6" />
      <circle cx="130" cy="60" r="23" fill="${leaf}" stroke="${leafDark}" stroke-width="1.6" />
      <circle cx="100" cy="44" r="27" fill="${leafLight}" stroke="${leafDark}" stroke-width="1.6" />
      <!-- Hoa anh đào -->
      <circle cx="76" cy="48" r="6.5" fill="#ffbfd3" stroke="#e36d94" stroke-width="1.3" />
      <circle cx="76" cy="48" r="2" fill="#ffe866" />
      <circle cx="124" cy="46" r="6.5" fill="#ffbfd3" stroke="#e36d94" stroke-width="1.3" />
      <circle cx="124" cy="46" r="2" fill="#ffe866" />
      <circle cx="100" cy="30" r="7" fill="#ffbfd3" stroke="#e36d94" stroke-width="1.3" />
      <circle cx="100" cy="30" r="2.2" fill="#ffe866" />
      <!-- Chùm quả anh đào đỏ mọng -->
      <circle cx="65" cy="70" r="5.5" fill="#e53953" stroke="#9e1b30" stroke-width="1.3" />
      <circle cx="75" cy="73" r="5.5" fill="#e53953" stroke="#9e1b30" stroke-width="1.3" />
      <circle cx="118" cy="68" r="5.5" fill="#e53953" stroke="#9e1b30" stroke-width="1.3" />
      <circle cx="128" cy="70" r="5.5" fill="#e53953" stroke="#9e1b30" stroke-width="1.3" />
      <circle cx="96" cy="54" r="5.5" fill="#e53953" stroke="#9e1b30" stroke-width="1.3" />
    `;
  }

  /* ------------------------------------------------------------------------
     4. Thao tác dữ liệu mục tiêu (Tạo, Tưới cây, Gia hạn, Trồng lại, Sửa, Xóa)
     ------------------------------------------------------------------------ */

  function createGoal({ name, targetDays, plantType }) {
    const today = getTodayStr();
    const speciesKeys = Object.keys(PLANT_SPECIES);
    const chosenType = plantType === 'random'
      ? speciesKeys[Math.floor(Math.random() * speciesKeys.length)]
      : plantType;

    const goal = {
      id: generateId(),
      name: name.trim(),
      plantType: chosenType,
      targetDays: Number(targetDays),
      startDate: today,
      deadlineDate: addDays(today, Number(targetDays) - 1),
      checkIns: [],
      status: 'active',
      history: [
        {
          date: today,
          type: 'created',
          text: `Gieo hạt "${name.trim()}" (${targetDays} ngày)`
        }
      ]
    };

    state.goals.unshift(goal);
    saveGoals();
    return goal;
  }

  function waterGoal(goalId) {
    const goal = state.goals.find((g) => g.id === goalId);
    if (!goal) return;

    const today = getTodayStr();
    const info = evaluateGoal(goal, today);

    if (info.status !== 'active') {
      showToast('Mục tiêu này hiện không thể tưới.');
      return;
    }
    if (info.wateredToday) {
      showToast('Hôm nay bạn đã tưới cây này rồi!');
      return;
    }

    goal.checkIns = [...new Set([...(goal.checkIns || []), today])].sort();
    goal.history = goal.history || [];
    goal.history.push({
      date: today,
      type: 'water',
      text: `Tưới cây (ngày ${goal.checkIns.length}/${goal.targetDays})`
    });

    const updatedInfo = evaluateGoal(goal, today);
    let justCompleted = false;
    if (updatedInfo.status === 'completed') {
      goal.status = 'completed';
      goal.history.push({
        date: today,
        type: 'completed',
        text: 'Hoàn thành mục tiêu — cây đã nở hoa kết trái!'
      });
      justCompleted = true;
    }

    state.splashingGoalId = goalId;
    saveGoals();
    renderCurrentView();

    setTimeout(() => {
      if (state.splashingGoalId === goalId) {
        state.splashingGoalId = null;
      }
    }, 900);

    if (justCompleted) {
      openCelebration(goal);
    } else {
      showToast(`💧 Đã tưới "${goal.name}" (${updatedInfo.checkedCount}/${updatedInfo.targetDays} ngày)!`);
    }
  }

  function extendGoal(goalId, extraDays) {
    const goal = state.goals.find((g) => g.id === goalId);
    if (!goal) return;

    const days = Math.max(1, Number(extraDays) || 7);
    const today = getTodayStr();
    // Nếu hạn cũ đã qua, gia hạn tính từ hôm nay để người dùng có đủ thêm `days` ngày
    const baseDate = diffDays(goal.deadlineDate, today) > 0 ? addDays(today, -1) : goal.deadlineDate;
    goal.deadlineDate = addDays(baseDate, days);
    goal.status = 'active';
    goal.history = goal.history || [];
    goal.history.push({
      date: today,
      type: 'extend',
      text: `Gia hạn thêm ${days} ngày (hạn mới: ${formatDateVi(goal.deadlineDate)})`
    });

    saveGoals();
    renderCurrentView();
    showToast(`⏳ Đã gia hạn thêm ${days} ngày cho "${goal.name}"!`);
  }

  function restartGoal(goalId) {
    const goal = state.goals.find((g) => g.id === goalId);
    if (!goal) return;

    const today = getTodayStr();
    goal.startDate = today;
    goal.deadlineDate = addDays(today, goal.targetDays - 1);
    goal.checkIns = [];
    goal.status = 'active';
    goal.history = goal.history || [];
    goal.history.push({
      date: today,
      type: 'restart',
      text: `Bắt đầu lại mục tiêu (${goal.targetDays} ngày mới)`
    });

    saveGoals();
    renderCurrentView();
    showToast(`🔄 Đã gieo hạt lại "${goal.name}" từ ngày hôm nay!`);
  }

  function updateGoal(goalId, { name, targetDays }) {
    const goal = state.goals.find((g) => g.id === goalId);
    if (!goal) return;

    const today = getTodayStr();
    const newName = name.trim();
    const newTarget = Math.max(1, Number(targetDays));

    const delta = newTarget - goal.targetDays;
    goal.name = newName;
    goal.targetDays = newTarget;
    if (delta !== 0) {
      goal.deadlineDate = addDays(goal.deadlineDate, delta);
    }

    const info = evaluateGoal(goal, today);
    goal.status = info.status;
    goal.history = goal.history || [];
    goal.history.push({
      date: today,
      type: 'edit',
      text: `Cập nhật mục tiêu: "${newName}" (${newTarget} ngày)`
    });

    saveGoals();
    renderCurrentView();
    showToast('✏️ Đã lưu thay đổi mục tiêu.');
  }

  function deleteGoal(goalId) {
    state.goals = state.goals.filter((g) => g.id !== goalId);
    saveGoals();
    showToast('🗑️ Đã xóa mục tiêu khỏi khu vườn.');
    switchView('garden');
  }

  /* ------------------------------------------------------------------------
     5. Điều hướng & Hiển thị các trang
     ------------------------------------------------------------------------ */

  function switchView(viewName, goalId = null) {
    state.activeView = viewName;
    if (goalId) {
      state.selectedGoalId = goalId;
      const goal = state.goals.find((g) => g.id === goalId);
      const refDate = goal ? parseDateStr(getTodayStr()) : new Date();
      state.calendarMonth = { year: refDate.getFullYear(), monthIndex: refDate.getMonth() };
    }

    document.querySelectorAll('.nav-btn').forEach((btn) => {
      const target = btn.dataset.view;
      btn.classList.toggle('is-active', target === viewName);
    });

    document.querySelectorAll('.view').forEach((sec) => {
      const isMatch = sec.id === `view-${viewName}`;
      sec.classList.toggle('is-active', isMatch);
      sec.hidden = !isMatch;
    });

    renderCurrentView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderCurrentView() {
    syncGoalStatuses();
    if (state.activeView === 'garden') {
      renderGardenView();
    } else if (state.activeView === 'add') {
      renderAddPreview();
    } else if (state.activeView === 'detail') {
      renderDetailView();
    } else if (state.activeView === 'stats') {
      renderStatsView();
    }
  }

  /* ---------- Trang 1: Khu vườn (Trang chủ) ---------- */
  function renderGardenView() {
    const grid = document.getElementById('garden-grid');
    const summaryEl = document.getElementById('garden-summary-text');
    const today = getTodayStr();

    const evaluated = state.goals.map((g) => ({ goal: g, info: evaluateGoal(g, today) }));
    const activeCount = evaluated.filter((x) => x.info.status === 'active').length;
    const completedCount = evaluated.filter((x) => x.info.status === 'completed').length;
    const thirstyCount = evaluated.filter((x) => x.info.isThirsty).length;

    if (!evaluated.length) {
      summaryEl.textContent = 'Khu vườn đang chờ hạt giống đầu tiên của bạn.';
    } else {
      const parts = [
        `${evaluated.length} cây`,
        `${activeCount} đang trồng`,
        `${completedCount} hoàn thành`
      ];
      if (thirstyCount > 0) parts.push(`${thirstyCount} cây đang khát nước`);
      summaryEl.textContent = parts.join(' • ');
    }

    const filtered = evaluated.filter(({ info }) => {
      if (state.filter === 'all') return true;
      return info.status === state.filter;
    });

    if (!filtered.length) {
      const emptyMsg = state.goals.length === 0
        ? 'Bạn chưa có cây nào trong khu vườn.'
        : 'Không có cây nào thuộc mục lọc này.';
      grid.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">🪴</div>
          <h3>${emptyMsg}</h3>
          <p>Hãy gieo một mục tiêu học tập mới và tưới nước mỗi ngày để cây lớn nhé!</p>
          <button type="button" class="btn btn-primary" id="empty-add-btn">🌱 Trồng cây đầu tiên</button>
        </div>
      `;
      document.getElementById('empty-add-btn').addEventListener('click', () => switchView('add'));
      return;
    }

    grid.innerHTML = filtered.map(({ goal, info }) => {
      const species = PLANT_SPECIES[goal.plantType] || PLANT_SPECIES.sunflower;
      const isWilted = info.status === 'wilted';
      const isCompleted = info.status === 'completed';

      let statusBadge = '';
      if (isCompleted) {
        statusBadge = '<span class="badge badge-completed">🎉 Hoàn thành</span>';
      } else if (isWilted) {
        statusBadge = '<span class="badge badge-wilted">🥀 Bị héo</span>';
      } else if (info.isThirsty) {
        statusBadge = '<span class="badge badge-thirsty">💧 Đang khát!</span>';
      } else if (info.wateredToday) {
        statusBadge = '<span class="badge badge-watered">✓ Đã tưới</span>';
      }

      let daysText = '';
      let daysClass = 'days-left';
      if (isCompleted) {
        daysText = 'Đã nở hoa kết trái';
      } else if (isWilted) {
        daysText = `Quá hạn ${info.overdueDays} ngày`;
        daysClass += ' is-overdue';
      } else if (info.daysRemaining === 1) {
        daysText = 'Hạn cuối hôm nay';
        daysClass += ' is-urgent';
      } else {
        daysText = `Còn ${info.daysRemaining} ngày`;
      }

      let actionButton = '';
      if (isCompleted) {
        actionButton = `<button type="button" class="btn btn-secondary" data-open-detail="${goal.id}">🌸 Xem thành quả</button>`;
      } else if (isWilted) {
        actionButton = `<button type="button" class="btn btn-amber" data-open-detail="${goal.id}">🌱 Cứu cây / Trồng lại</button>`;
      } else if (info.wateredToday) {
        actionButton = `<button type="button" class="btn btn-watered" disabled>✓ Đã tưới hôm nay</button>`;
      } else {
        actionButton = `<button type="button" class="btn btn-water" data-water-id="${goal.id}">💧 Tưới cây</button>`;
      }

      const splashHtml = state.splashingGoalId === goal.id
        ? '<span class="water-splash" aria-hidden="true">💦</span>'
        : '';

      const thirstyBanner = info.isThirsty
        ? '<div class="thirsty-banner">⚠️ Bạn đã bỏ lỡ hôm qua — cây đang khát nước!</div>'
        : '';

      const svg = renderPlantSvg(goal.plantType, info.stage, {
        wilted: isWilted,
        thirsty: info.isThirsty,
        completed: isCompleted
      });

      return `
        <article class="card plant-card ${isWilted ? 'is-wilted' : ''} ${isCompleted ? 'is-completed' : ''}">
          <div class="card-top-badges">
            <span class="badge badge-species">${species.emoji} ${species.name}</span>
            ${statusBadge}
          </div>

          <button type="button" class="plant-visual-btn" data-open-detail="${goal.id}" aria-label="Xem chi tiết ${escapeHtml(goal.name)}">
            ${splashHtml}
            ${svg}
          </button>

          <div class="plant-info">
            <button type="button" class="plant-title-btn" data-open-detail="${goal.id}">
              ${escapeHtml(goal.name)}
            </button>

            <div class="plant-meta-row">
              <span class="stage-label">${isWilted ? 'Cây bị héo' : `Giai đoạn ${info.stage}/6: ${info.stageName}`}</span>
              <span class="${daysClass}">${daysText}</span>
            </div>

            <div class="progress-wrap">
              <div class="progress-header">
                <span>Tiến độ</span>
                <span>${info.checkedCount}/${info.targetDays} ngày (${info.percent}%)</span>
              </div>
              <div class="progress-track" role="progressbar" aria-valuenow="${info.percent}" aria-valuemin="0" aria-valuemax="100">
                <div class="progress-fill" style="width: ${info.percent}%"></div>
              </div>
            </div>

            ${thirstyBanner}

            <div class="card-actions">
              ${actionButton}
            </div>
          </div>
        </article>
      `;
    }).join('');

    grid.querySelectorAll('[data-water-id]').forEach((btn) => {
      btn.addEventListener('click', () => waterGoal(btn.dataset.waterId));
    });

    grid.querySelectorAll('[data-open-detail]').forEach((el) => {
      el.addEventListener('click', () => switchView('detail', el.dataset.openDetail));
    });
  }

  /* ---------- Trang 2: Thêm mục tiêu (Xem trước cây) ---------- */
  function renderAddPreview() {
    const selectedRadio = document.querySelector('input[name="plantType"]:checked');
    const val = selectedRadio ? selectedRadio.value : 'random';
    const previewType = val === 'random' ? 'sunflower' : val;
    const previewBox = document.getElementById('add-plant-preview');
    const captionEl = document.getElementById('add-preview-caption');

    previewBox.innerHTML = renderPlantSvg(previewType, 6, { completed: true });
    captionEl.textContent = val === 'random'
      ? 'Chọn "Ngẫu nhiên" để hệ thống tự chọn cho bạn một loài cây bất ngờ!'
      : PLANT_SPECIES[previewType].caption;
  }

  /* ---------- Trang 3: Chi tiết mục tiêu ---------- */
  function renderDetailView() {
    const container = document.getElementById('detail-content');
    const goal = state.goals.find((g) => g.id === state.selectedGoalId);
    if (!goal) {
      switchView('garden');
      return;
    }

    const today = getTodayStr();
    const info = evaluateGoal(goal, today);
    const species = PLANT_SPECIES[goal.plantType] || PLANT_SPECIES.sunflower;
    const isWilted = info.status === 'wilted';
    const isCompleted = info.status === 'completed';

    const svg = renderPlantSvg(goal.plantType, info.stage, {
      wilted: isWilted,
      thirsty: info.isThirsty,
      completed: isCompleted
    });

    const stepperHtml = STAGE_NAMES.map((label, idx) => {
      const stageNum = idx + 1;
      const cls = [
        'stage-step',
        !isWilted && info.stage >= stageNum ? 'is-reached' : '',
        !isWilted && info.stage === stageNum ? 'is-current' : ''
      ].filter(Boolean).join(' ');
      return `<div class="${cls}">${stageNum}. ${label}</div>`;
    }).join('');

    let primaryControl = '';
    if (isCompleted) {
      primaryControl = `
        <button type="button" class="btn btn-watered" disabled style="width:100%">
          🎉 Chúc mừng! Mục tiêu đã hoàn thành trọn vẹn
        </button>
      `;
    } else if (isWilted) {
      primaryControl = `
        <div class="wilted-recovery-box">
          <h4>🥀 Ôi không, hạn chót đã qua và cây bị héo!</h4>
          <p>Bạn có thể gia hạn thêm ngày để tiếp tục chăm sóc, hoặc bắt đầu lại từ hạt giống.</p>
          <div class="recovery-actions">
            <button type="button" id="detail-extend-btn" class="btn btn-amber">⏳ Gia hạn thêm ngày</button>
            <button type="button" id="detail-restart-btn" class="btn btn-secondary">🔄 Bắt đầu lại</button>
          </div>
        </div>
      `;
    } else if (info.wateredToday) {
      primaryControl = `
        <button type="button" class="btn btn-watered" disabled style="width:100%">
          ✓ Hôm nay bạn đã tưới cây rồi
        </button>
      `;
    } else {
      primaryControl = `
        <button type="button" id="detail-water-btn" class="btn btn-water" style="width:100%">
          💧 Tưới cây hôm nay
        </button>
      `;
    }

    const splashHtml = state.splashingGoalId === goal.id
      ? '<span class="water-splash" aria-hidden="true">💦</span>'
      : '';

    const historyItems = [...(goal.history || [])].reverse();
    const historyHtml = historyItems.length
      ? historyItems.map((item) => `
          <li class="history-item">
            <span>${escapeHtml(item.text)}</span>
            <span class="history-date">${formatDateVi(item.date)}</span>
          </li>
        `).join('')
      : '<li class="history-item"><span>Chưa có hoạt động nào.</span></li>';

    container.innerHTML = `
      <div class="card detail-plant-card ${isWilted ? 'is-wilted' : ''}">
        <div class="detail-svg-stage">
          ${splashHtml}
          ${svg}
        </div>

        <h2 id="detail-title" class="detail-title">${escapeHtml(goal.name)}</h2>
        <div class="detail-badges">
          <span class="badge badge-species">${species.emoji} ${species.name}</span>
          ${isCompleted ? '<span class="badge badge-completed">🎉 Hoàn thành</span>' : ''}
          ${isWilted ? '<span class="badge badge-wilted">🥀 Bị héo</span>' : ''}
          ${info.isThirsty ? '<span class="badge badge-thirsty">💧 Cây đang khát!</span>' : ''}
        </div>

        <div class="progress-wrap">
          <div class="progress-header">
            <span>${isWilted ? 'Cây bị héo' : `Giai đoạn ${info.stage}/6: ${info.stageName}`}</span>
            <span>${info.checkedCount}/${info.targetDays} ngày (${info.percent}%)</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width: ${info.percent}%"></div>
          </div>
        </div>

        <div class="stage-stepper" aria-label="Tiến trình 6 giai đoạn">${stepperHtml}</div>

        <div class="detail-facts">
          <div class="fact-box">
            <span class="fact-label">Ngày bắt đầu</span>
            <span class="fact-value">${formatDateVi(goal.startDate)}</span>
          </div>
          <div class="fact-box">
            <span class="fact-label">Hạn chót</span>
            <span class="fact-value">${formatDateVi(goal.deadlineDate)}</span>
          </div>
          <div class="fact-box">
            <span class="fact-label">Thời gian còn lại</span>
            <span class="fact-value">${isCompleted ? 'Đã xong' : isWilted ? `Quá hạn ${info.overdueDays} ngày` : `${info.daysRemaining} ngày`}</span>
          </div>
          <div class="fact-box">
            <span class="fact-label">Chuỗi của cây</span>
            <span class="fact-value">🔥 ${info.plantStreak} ngày</span>
          </div>
        </div>

        ${primaryControl}
      </div>

      <div class="detail-right-col">
        <div class="card calendar-card">
          ${renderCalendarHtml(goal, info, today)}
        </div>

        <div class="card history-card">
          <h3>Nhật ký chăm sóc cây</h3>
          <ul class="history-list">${historyHtml}</ul>
        </div>
      </div>
    `;

    const waterBtn = document.getElementById('detail-water-btn');
    if (waterBtn) waterBtn.addEventListener('click', () => waterGoal(goal.id));

    const extendBtn = document.getElementById('detail-extend-btn');
    if (extendBtn) extendBtn.addEventListener('click', () => openExtendModal(goal));

    const restartBtn = document.getElementById('detail-restart-btn');
    if (restartBtn) restartBtn.addEventListener('click', () => openRestartModal(goal));

    const prevMonthBtn = document.getElementById('cal-prev-btn');
    const nextMonthBtn = document.getElementById('cal-next-btn');
    if (prevMonthBtn) {
      prevMonthBtn.addEventListener('click', () => shiftCalendarMonth(-1));
    }
    if (nextMonthBtn) {
      nextMonthBtn.addEventListener('click', () => shiftCalendarMonth(1));
    }
  }

  function shiftCalendarMonth(delta) {
    if (!state.calendarMonth) return;
    const d = new Date(state.calendarMonth.year, state.calendarMonth.monthIndex + delta, 1);
    state.calendarMonth = { year: d.getFullYear(), monthIndex: d.getMonth() };
    renderDetailView();
  }

  function renderCalendarHtml(goal, info, today) {
    const monthState = state.calendarMonth || {
      year: parseDateStr(today).getFullYear(),
      monthIndex: parseDateStr(today).getMonth()
    };
    const { year, monthIndex } = monthState;
    const firstDay = new Date(year, monthIndex, 1);
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    // Thứ 2 là cột đầu tiên (0..6)
    const startOffset = (firstDay.getDay() + 6) % 7;
    const checkSet = new Set(info.checkIns);

    const cells = [];
    for (let i = 0; i < startOffset; i += 1) {
      cells.push('<div class="cal-day is-empty"></div>');
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateStr = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const inRange = diffDays(goal.startDate, dateStr) >= 0 && diffDays(dateStr, goal.deadlineDate) >= 0;
      const isChecked = checkSet.has(dateStr);
      const isToday = dateStr === today;
      const isDeadline = dateStr === goal.deadlineDate;
      const isPast = diffDays(dateStr, today) > 0;
      const isMissed = inRange && isPast && !isChecked;

      const cls = [
        'cal-day',
        inRange ? 'is-in-range' : '',
        isChecked ? 'is-checked' : '',
        isMissed ? 'is-missed' : '',
        isToday ? 'is-today' : '',
        isDeadline ? 'is-deadline' : ''
      ].filter(Boolean).join(' ');

      const titleHint = isChecked
        ? `${formatDateVi(dateStr)}: Đã tưới cây`
        : isMissed
        ? `${formatDateVi(dateStr)}: Bỏ lỡ`
        : isDeadline
        ? `${formatDateVi(dateStr)}: Hạn chót`
        : formatDateVi(dateStr);

      cells.push(`<div class="${cls}" title="${titleHint}"><span>${day}</span></div>`);
    }

    const monthTitle = `Tháng ${monthIndex + 1}/${year}`;

    return `
      <div class="calendar-header">
        <h3>Lịch tưới cây</h3>
        <div class="calendar-nav">
          <button type="button" id="cal-prev-btn" class="icon-btn" aria-label="Tháng trước">‹</button>
          <span class="calendar-month-label">${monthTitle}</span>
          <button type="button" id="cal-next-btn" class="icon-btn" aria-label="Tháng sau">›</button>
        </div>
      </div>

      <div class="calendar-weekdays">
        <span>T2</span><span>T3</span><span>T4</span><span>T5</span><span>T6</span><span>T7</span><span>CN</span>
      </div>
      <div class="calendar-days">
        ${cells.join('')}
      </div>

      <div class="calendar-legend">
        <span class="legend-item"><span class="legend-dot legend-checked"></span> Đã tưới (💧)</span>
        <span class="legend-item"><span class="legend-dot legend-missed"></span> Bỏ lỡ</span>
        <span class="legend-item"><span class="legend-dot legend-today"></span> Hôm nay</span>
        <span class="legend-item">🏁 Hạn chót</span>
      </div>
    `;
  }

  /* ---------- Trang 4: Thống kê ---------- */
  function renderStatsView() {
    const container = document.getElementById('stats-content');
    const today = getTodayStr();
    const evaluated = state.goals.map((g) => ({ goal: g, info: evaluateGoal(g, today) }));

    const totalPlants = evaluated.length;
    const completedCount = evaluated.filter((x) => x.info.status === 'completed').length;
    const activeCount = evaluated.filter((x) => x.info.status === 'active').length;
    const wiltedCount = evaluated.filter((x) => x.info.status === 'wilted').length;
    const totalWaterings = evaluated.reduce((sum, x) => sum + x.info.checkedCount, 0);
    const currentStreak = computeGlobalStreak(state.goals, today);

    const speciesRows = Object.values(PLANT_SPECIES).map((sp) => {
      const count = evaluated.filter((x) => x.goal.plantType === sp.id).length;
      const pct = totalPlants ? Math.round((count / totalPlants) * 100) : 0;
      return `
        <div>
          <div class="breakdown-row-head">
            <span>${sp.emoji} ${sp.name}</span>
            <span>${count} cây (${pct}%)</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    }).join('');

    const statusItems = [
      { label: '🌱 Đang trồng', count: activeCount },
      { label: '🌸 Đã hoàn thành', count: completedCount },
      { label: '🥀 Đang bị héo', count: wiltedCount }
    ];

    const statusRows = statusItems.map((item) => {
      const pct = totalPlants ? Math.round((item.count / totalPlants) * 100) : 0;
      return `
        <div>
          <div class="breakdown-row-head">
            <span>${item.label}</span>
            <span>${item.count} cây (${pct}%)</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    }).join('');

    container.innerHTML = `
      <div class="kpi-grid">
        <div class="card kpi-card">
          <div class="kpi-icon">🪴</div>
          <div>
            <div class="kpi-value">${totalPlants}</div>
            <div class="kpi-label">Tổng số cây đã trồng</div>
          </div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-icon">🏆</div>
          <div>
            <div class="kpi-value">${completedCount}</div>
            <div class="kpi-label">Mục tiêu hoàn thành</div>
          </div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-icon">🔥</div>
          <div>
            <div class="kpi-value">${currentStreak} ngày</div>
            <div class="kpi-label">Chuỗi ngày học liên tiếp</div>
          </div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-icon">💧</div>
          <div>
            <div class="kpi-value">${totalWaterings}</div>
            <div class="kpi-label">Tổng lượt tưới cây</div>
          </div>
        </div>
      </div>

      <div class="stats-panels">
        <div class="card stats-panel">
          <h3>Phân bố theo trạng thái</h3>
          <div class="breakdown-list">${statusRows}</div>
        </div>
        <div class="card stats-panel">
          <h3>Bộ sưu tập loài cây</h3>
          <div class="breakdown-list">${speciesRows}</div>
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     6. Modal (Chỉnh sửa, Gia hạn, Bắt đầu lại, Xóa) & Lớp phủ ăn mừng
     ------------------------------------------------------------------------ */

  function openModal(title, bodyHtml) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    document.getElementById('modal-backdrop').hidden = false;
  }

  function closeModal() {
    document.getElementById('modal-backdrop').hidden = true;
    document.getElementById('modal-body').innerHTML = '';
  }

  function openEditModal(goal) {
    openModal('Chỉnh sửa mục tiêu', `
      <form id="edit-goal-form">
        <div class="form-group">
          <label for="edit-name">Tên mục tiêu</label>
          <input id="edit-name" type="text" maxlength="80" value="${escapeHtml(goal.name)}" required />
        </div>
        <div class="form-group">
          <label for="edit-days">Tổng số ngày cần học</label>
          <input id="edit-days" type="number" min="${Math.max(1, goal.checkIns.length)}" max="365" value="${goal.targetDays}" required />
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" id="modal-cancel-btn">Hủy</button>
          <button type="submit" class="btn btn-primary">Lưu thay đổi</button>
        </div>
      </form>
    `);

    document.getElementById('modal-cancel-btn').addEventListener('click', closeModal);
    document.getElementById('edit-goal-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('edit-name').value.trim();
      const targetDays = Number(document.getElementById('edit-days').value);
      if (!name || !Number.isFinite(targetDays) || targetDays < 1) return;
      updateGoal(goal.id, { name, targetDays });
      closeModal();
    });
  }

  function openExtendModal(goal) {
    openModal('Gia hạn mục tiêu', `
      <form id="extend-goal-form">
        <p style="margin-top:0;color:var(--text-muted)">
          Chọn số ngày gia hạn thêm tính từ hôm nay để cứu cây <strong>${escapeHtml(goal.name)}</strong>:
        </p>
        <div class="form-group">
          <label for="extend-days">Số ngày gia hạn thêm</label>
          <input id="extend-days" type="number" min="1" max="180" value="7" required />
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" id="modal-cancel-btn">Hủy</button>
          <button type="submit" class="btn btn-amber">⏳ Gia hạn ngay</button>
        </div>
      </form>
    `);

    document.getElementById('modal-cancel-btn').addEventListener('click', closeModal);
    document.getElementById('extend-goal-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const days = Number(document.getElementById('extend-days').value);
      if (!Number.isFinite(days) || days < 1) return;
      extendGoal(goal.id, days);
      closeModal();
    });
  }

  function openRestartModal(goal) {
    openModal('Bắt đầu lại mục tiêu?', `
      <p style="margin-top:0;color:var(--text-muted)">
        Toàn bộ số ngày đã tưới của <strong>${escapeHtml(goal.name)}</strong> sẽ được đặt lại về 0 và bắt đầu lại ${goal.targetDays} ngày từ hôm nay.
      </p>
      <div class="form-actions">
        <button type="button" class="btn btn-secondary" id="modal-cancel-btn">Hủy</button>
        <button type="button" class="btn btn-primary" id="modal-confirm-restart">🔄 Bắt đầu lại</button>
      </div>
    `);
    document.getElementById('modal-cancel-btn').addEventListener('click', closeModal);
    document.getElementById('modal-confirm-restart').addEventListener('click', () => {
      restartGoal(goal.id);
      closeModal();
    });
  }

  function openDeleteModal(goal) {
    openModal('Xóa mục tiêu?', `
      <p style="margin-top:0;color:var(--text-muted)">
        Bạn có chắc muốn xóa cây <strong>${escapeHtml(goal.name)}</strong> khỏi khu vườn? Hành động này không thể hoàn tác.
      </p>
      <div class="form-actions">
        <button type="button" class="btn btn-secondary" id="modal-cancel-btn">Hủy</button>
        <button type="button" class="btn btn-danger-outline" id="modal-confirm-delete">🗑️ Xác nhận xóa</button>
      </div>
    `);
    document.getElementById('modal-cancel-btn').addEventListener('click', closeModal);
    document.getElementById('modal-confirm-delete').addEventListener('click', () => {
      closeModal();
      deleteGoal(goal.id);
    });
  }

  function openCelebration(goal) {
    const overlay = document.getElementById('celebration-overlay');
    const svgBox = document.getElementById('celebration-svg');
    const msgEl = document.getElementById('celebration-message');
    const confettiLayer = document.getElementById('confetti-layer');

    svgBox.innerHTML = renderPlantSvg(goal.plantType, 6, { completed: true });
    msgEl.textContent = `Bạn đã hoàn thành đủ ${goal.targetDays} ngày cho mục tiêu "${goal.name}" đúng hạn!`;

    const colors = ['#34d399', '#fbbf24', '#f472b6', '#60a5fa', '#a78bfa'];
    confettiLayer.innerHTML = Array.from({ length: 38 }, (_, i) => {
      const left = Math.round(Math.random() * 100);
      const delay = (Math.random() * 0.7).toFixed(2);
      const color = colors[i % colors.length];
      return `<span class="confetti-piece" style="left:${left}%;background:${color};animation-delay:${delay}s"></span>`;
    }).join('');

    overlay.hidden = false;
  }

  function closeCelebration() {
    document.getElementById('celebration-overlay').hidden = true;
    document.getElementById('confetti-layer').innerHTML = '';
  }

  function showToast(message) {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3200);
  }

  /* ------------------------------------------------------------------------
     7. Gắn sự kiện khởi tạo ứng dụng
     ------------------------------------------------------------------------ */

  function bindEvents() {
    // Điều hướng thanh menu trên cùng
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    // Bộ lọc trên trang Khu vườn
    document.querySelectorAll('.filter-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        state.filter = chip.dataset.filter;
        document.querySelectorAll('.filter-chip').forEach((c) => {
          c.classList.toggle('is-active', c === chip);
        });
        renderGardenView();
      });
    });

    // Chọn nhanh số ngày ở trang Thêm mục tiêu
    const daysInput = document.getElementById('goal-days');
    document.querySelectorAll('.preset-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        daysInput.value = chip.dataset.days;
        document.querySelectorAll('.preset-chip').forEach((c) => c.classList.toggle('is-selected', c === chip));
      });
    });

    daysInput.addEventListener('input', () => {
      document.querySelectorAll('.preset-chip').forEach((c) => {
        c.classList.toggle('is-selected', c.dataset.days === daysInput.value);
      });
    });

    // Đổi xem trước khi chọn loài cây
    document.querySelectorAll('input[name="plantType"]').forEach((radio) => {
      radio.addEventListener('change', renderAddPreview);
    });

    document.getElementById('cancel-add-btn').addEventListener('click', () => switchView('garden'));

    // Xử lý gửi biểu mẫu tạo mục tiêu mới
    const addForm = document.getElementById('add-goal-form');
    addForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const nameInput = document.getElementById('goal-name');
      const nameErr = document.getElementById('goal-name-error');
      const daysErr = document.getElementById('goal-days-error');

      const name = nameInput.value.trim();
      const targetDays = Number(daysInput.value);
      let hasError = false;

      if (!name) {
        nameErr.textContent = 'Vui lòng nhập tên mục tiêu học tập.';
        nameErr.hidden = false;
        hasError = true;
      } else {
        nameErr.hidden = true;
      }

      if (!Number.isInteger(targetDays) || targetDays < 1 || targetDays > 365) {
        daysErr.textContent = 'Vui lòng nhập số ngày từ 1 đến 365.';
        daysErr.hidden = false;
        hasError = true;
      } else {
        daysErr.hidden = true;
      }

      if (hasError) return;

      const selectedPlant = document.querySelector('input[name="plantType"]:checked').value;
      const newGoal = createGoal({ name, targetDays, plantType: selectedPlant });

      addForm.reset();
      daysInput.value = '14';
      document.querySelectorAll('.preset-chip').forEach((c) => {
        c.classList.toggle('is-selected', c.dataset.days === '14');
      });

      showToast(`🌱 Đã gieo hạt "${newGoal.name}" thành công!`);
      switchView('garden');
    });

    // Nút điều khiển trên trang Chi tiết
    document.getElementById('detail-back-btn').addEventListener('click', () => switchView('garden'));
    document.getElementById('detail-edit-btn').addEventListener('click', () => {
      const goal = state.goals.find((g) => g.id === state.selectedGoalId);
      if (goal) openEditModal(goal);
    });
    document.getElementById('detail-delete-btn').addEventListener('click', () => {
      const goal = state.goals.find((g) => g.id === state.selectedGoalId);
      if (goal) openDeleteModal(goal);
    });

    // Modal & Celebration
    document.getElementById('modal-close-btn').addEventListener('click', closeModal);
    document.getElementById('modal-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'modal-backdrop') closeModal();
    });
    document.getElementById('celebration-close-btn').addEventListener('click', closeCelebration);
  }

  function init() {
    state.goals = loadGoals();
    syncGoalStatuses();
    bindEvents();
    renderAddPreview();
    renderGardenView();
  }

  document.addEventListener('DOMContentLoaded', init);
})();

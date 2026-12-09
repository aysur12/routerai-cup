import {
  PLAYERS,
  getTodayWorkDate,
  getWeekStartIso,
  shiftWeekIso,
  getMonthKey,
  shiftMonthKey,
  formatWorkWeekLabel,
  formatMonthLabel,
  formatMatchDate,
  filterMatchesByPeriod,
  computeSummary,
  buildPeriodArchive,
  sortMatchesChronologically,
} from './stats.js';
import {
  loadMatches,
  addMatch,
  deleteMatch,
  getActiveSupabaseConfig,
  saveLocalSupabaseConfig,
  testSupabaseConnection,
  resetLocalSeedData,
} from './storage.js';

const todayWorkDate = getTodayWorkDate();

const state = {
  matches: [],
  storageMode: 'local',
  periodType: 'week', // 'week' | 'month' | 'all'
  selectedWeek: getWeekStartIso(todayWorkDate),
  selectedMonth: getMonthKey(todayWorkDate),
  lastKnownToday: todayWorkDate,
  dateAutoSync: true,
  archiveGroup: 'week', // 'week' | 'month'
  busy: false,
  toastTimer: null,
};

const els = {
  storageDot: document.getElementById('storageDot'),
  storageText: document.getElementById('storageText'),
  refreshBtn: document.getElementById('refreshBtn'),
  settingsBtn: document.getElementById('settingsBtn'),

  periodTabs: Array.from(document.querySelectorAll('[data-period]')),
  periodNav: document.getElementById('periodNav'),
  prevPeriodBtn: document.getElementById('prevPeriodBtn'),
  nextPeriodBtn: document.getElementById('nextPeriodBtn'),
  todayPeriodBtn: document.getElementById('todayPeriodBtn'),
  periodLabel: document.getElementById('periodLabel'),

  aisurScore: document.getElementById('aisurScore'),
  kolyaScore: document.getElementById('kolyaScore'),
  aisurRate: document.getElementById('aisurRate'),
  kolyaRate: document.getElementById('kolyaRate'),
  scoreDiff: document.getElementById('scoreDiff'),
  periodTotal: document.getElementById('periodTotal'),
  winAisurBtn: document.getElementById('winAisurBtn'),
  winKolyaBtn: document.getElementById('winKolyaBtn'),

  tugFill: document.getElementById('tugFill'),
  tugAisurLabel: document.getElementById('tugAisurLabel'),
  tugKolyaLabel: document.getElementById('tugKolyaLabel'),

  matchDateInput: document.getElementById('matchDateInput'),
  undoBtn: document.getElementById('undoBtn'),

  statsScopeLabel: document.getElementById('statsScopeLabel'),
  currentStreakValue: document.getElementById('currentStreakValue'),
  currentStreakSub: document.getElementById('currentStreakSub'),
  bestAisurStreak: document.getElementById('bestAisurStreak'),
  bestKolyaStreak: document.getElementById('bestKolyaStreak'),
  avgPerDayValue: document.getElementById('avgPerDayValue'),
  daysPlayedSub: document.getElementById('daysPlayedSub'),

  chartEmpty: document.getElementById('chartEmpty'),
  leadChart: document.getElementById('leadChart'),

  archiveTabs: Array.from(document.querySelectorAll('[data-archive]')),
  archiveList: document.getElementById('archiveList'),

  historyCountLabel: document.getElementById('historyCountLabel'),
  historyList: document.getElementById('historyList'),

  settingsModal: document.getElementById('settingsModal'),
  modalBackdrop: document.getElementById('modalBackdrop'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  sbUrlInput: document.getElementById('sbUrlInput'),
  sbKeyInput: document.getElementById('sbKeyInput'),
  sbStatusMsg: document.getElementById('sbStatusMsg'),
  saveSupabaseBtn: document.getElementById('saveSupabaseBtn'),
  disconnectSupabaseBtn: document.getElementById('disconnectSupabaseBtn'),
  exportJsonBtn: document.getElementById('exportJsonBtn'),
  resetLocalBtn: document.getElementById('resetLocalBtn'),

  toast: document.getElementById('toast'),
};

function pluralize(count, one, few, many) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('toast_visible');
  if (state.toastTimer) {
    clearTimeout(state.toastTimer);
  }
  state.toastTimer = setTimeout(() => {
    els.toast.classList.remove('toast_visible');
  }, 2600);
}

function bumpScoreElement(el) {
  el.classList.remove('player-card__score_bump');
  void el.offsetWidth;
  el.classList.add('player-card__score_bump');
  setTimeout(() => {
    el.classList.remove('player-card__score_bump');
  }, 190);
}

function setStorageBadge(mode, errorText = '') {
  els.storageDot.classList.remove('status-badge__dot_state_cloud', 'status-badge__dot_state_error');
  if (errorText) {
    els.storageDot.classList.add('status-badge__dot_state_error');
    els.storageText.textContent = errorText;
    return;
  }
  if (mode === 'supabase') {
    els.storageDot.classList.add('status-badge__dot_state_cloud');
    els.storageText.textContent = 'Supabase подключён';
  } else {
    els.storageText.textContent = 'Локальный режим';
  }
}

function getCurrentPeriodKey() {
  if (state.periodType === 'week') return state.selectedWeek;
  if (state.periodType === 'month') return state.selectedMonth;
  return 'all';
}

function renderChart(leadSeries) {
  const svg = els.leadChart;
  if (leadSeries.length <= 1) {
    svg.innerHTML = '';
    els.chartEmpty.classList.remove('chart-box__empty_hidden');
    return;
  }

  els.chartEmpty.classList.add('chart-box__empty_hidden');

  const width = 600;
  const height = 220;
  const padX = 28;
  const padY = 24;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const maxAbs = Math.max(2, ...leadSeries.map((p) => Math.abs(p.diff)));
  const zeroY = padY + innerH / 2;

  const points = leadSeries.map((p, idx) => {
    const x = padX + (idx / (leadSeries.length - 1)) * innerW;
    const y = zeroY - (p.diff / maxAbs) * (innerH / 2);
    return { ...p, x, y };
  });

  const polylinePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const lastPoint = points[points.length - 1];
  const strokeColor = lastPoint.diff > 0 ? '#60a5fa' : lastPoint.diff < 0 ? '#f87171' : '#94a3b8';

  const dotsMarkup = points
    .slice(1)
    .map((p) => {
      const fill = p.winner === 'aisur' ? '#3b82f6' : '#ef4444';
      const sign = p.diff > 0 ? `+${p.diff}` : `${p.diff}`;
      const title = `${p.label} · Счёт ${p.score} (разрыв ${sign})`;
      return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="${fill}" stroke="#0f172a" stroke-width="1.5"><title>${title}</title></circle>`;
    })
    .join('');

  svg.innerHTML = `
    <line x1="${padX}" y1="${zeroY.toFixed(1)}" x2="${width - padX}" y2="${zeroY.toFixed(1)}" stroke="rgba(148,163,184,0.28)" stroke-dasharray="4 4" stroke-width="1" />
    <text x="6" y="${padY + 4}" fill="#60a5fa" font-size="11" font-weight="700">+${maxAbs}</text>
    <text x="8" y="${zeroY + 4}" fill="#64748b" font-size="11" font-weight="600">0</text>
    <text x="6" y="${height - padY + 4}" fill="#f87171" font-size="11" font-weight="700">-${maxAbs}</text>
    <polyline fill="none" stroke="${strokeColor}" stroke-width="2.75" stroke-linejoin="round" stroke-linecap="round" points="${polylinePoints}" />
    ${dotsMarkup}
  `;
}

function renderArchive() {
  const rows = buildPeriodArchive(state.matches, state.archiveGroup);
  const currentKey = state.archiveGroup === 'week' ? state.selectedWeek : state.selectedMonth;
  const isMatchingPeriodType = state.periodType === state.archiveGroup;

  if (rows.length === 0) {
    els.archiveList.innerHTML = '<div class="history-empty">Пока нет сыгранных партий</div>';
    return;
  }

  els.archiveList.innerHTML = rows
    .map((row) => {
      const isActive = isMatchingPeriodType && row.key === currentKey;
      const activeClass = isActive ? ' archive-row_active' : '';
      let winnerBadge = '<span class="archive-row__winner">Ничья</span>';
      if (row.leader === 'aisur') {
        winnerBadge = '<span class="archive-row__winner archive-row__winner_side_aisur">🏆 Айсур</span>';
      } else if (row.leader === 'kolya') {
        winnerBadge = '<span class="archive-row__winner archive-row__winner_side_kolya">🏆 Коля</span>';
      }

      return `
        <button type="button" class="archive-row${activeClass}" data-jump-type="${state.archiveGroup}" data-jump-key="${row.key}">
          <span class="archive-row__period">${row.label}</span>
          <span class="archive-row__right">
            <span class="archive-row__score">${row.aisur} : ${row.kolya}</span>
            ${winnerBadge}
          </span>
        </button>
      `;
    })
    .join('');
}

function renderHistory(orderedPeriodMatches) {
  const count = orderedPeriodMatches.length;
  els.historyCountLabel.textContent = `${count} ${pluralize(count, 'партия', 'партии', 'партий')}`;

  if (count === 0) {
    els.historyList.innerHTML = '<div class="history-empty">За этот период партий пока нет</div>';
    return;
  }

  const newestFirst = [...orderedPeriodMatches].reverse();
  els.historyList.innerHTML = newestFirst
    .map((match) => {
      const isAisur = match.winner === 'aisur';
      const pillClass = isAisur
        ? 'history-item__pill history-item__pill_side_aisur'
        : 'history-item__pill history-item__pill_side_kolya';
      const scoreText = isAisur ? '1 : 0' : '0 : 1';
      const winnerName = PLAYERS[match.winner].name;

      return `
        <div class="history-item">
          <div class="history-item__info">
            <span class="${pillClass}">${winnerName}</span>
            <span class="history-item__score">${scoreText}</span>
          </div>
          <div class="history-item__meta">
            <span class="history-item__date">${formatMatchDate(match.played_at)}</span>
            <button type="button" class="history-item__delete" data-delete-id="${match.id}" title="Удалить партию" aria-label="Удалить партию">
              ×
            </button>
          </div>
        </div>
      `;
    })
    .join('');
}

function getLastAddedMatch(matches) {
  if (!matches || matches.length === 0) return null;
  return matches.reduce((latest, current) => {
    const latestTs = latest.created_at ? Date.parse(latest.created_at) : 0;
    const currentTs = current.created_at ? Date.parse(current.created_at) : 0;
    if (currentTs !== latestTs) {
      return currentTs > latestTs ? current : latest;
    }
    if (current.played_at !== latest.played_at) {
      return current.played_at > latest.played_at ? current : latest;
    }
    return String(current.id).localeCompare(String(latest.id)) > 0 ? current : latest;
  });
}

function render() {
  // Табы периода
  els.periodTabs.forEach((tab) => {
    const active = tab.dataset.period === state.periodType;
    tab.classList.toggle('segmented__item_active', active);
    tab.setAttribute('aria-selected', String(active));
  });

  // Навигация периода
  if (state.periodType === 'all') {
    els.periodNav.classList.add('period-nav_hidden');
    els.statsScopeLabel.textContent = 'За всё время';
  } else {
    els.periodNav.classList.remove('period-nav_hidden');
    if (state.periodType === 'week') {
      const label = formatWorkWeekLabel(state.selectedWeek);
      els.periodLabel.textContent = label;
      els.statsScopeLabel.textContent = `Неделя: ${label}`;
    } else {
      const label = formatMonthLabel(state.selectedMonth);
      els.periodLabel.textContent = label;
      els.statsScopeLabel.textContent = label;
    }
  }

  // Фильтрация и подсчёт
  const periodMatches = filterMatchesByPeriod(state.matches, state.periodType, getCurrentPeriodKey());
  const summary = computeSummary(periodMatches);
  const allSummary = computeSummary(state.matches);

  // Счёт и проценты
  els.aisurScore.textContent = String(summary.aisur);
  els.kolyaScore.textContent = String(summary.kolya);
  els.aisurRate.textContent = `${summary.aisurPct}%`;
  els.kolyaRate.textContent = `${summary.kolyaPct}%`;

  els.scoreDiff.classList.remove('scoreboard__diff_side_aisur', 'scoreboard__diff_side_kolya');
  if (summary.diff > 0) {
    els.scoreDiff.textContent = `Айсур +${summary.diff}`;
    els.scoreDiff.classList.add('scoreboard__diff_side_aisur');
  } else if (summary.diff < 0) {
    els.scoreDiff.textContent = `Коля +${Math.abs(summary.diff)}`;
    els.scoreDiff.classList.add('scoreboard__diff_side_kolya');
  } else {
    els.scoreDiff.textContent = 'Ничья';
  }

  els.periodTotal.textContent = `${summary.total} ${pluralize(summary.total, 'партия', 'партии', 'партий')}`;

  // Полоска перевеса
  const ratio = summary.total > 0 ? summary.aisur / summary.total : 0.5;
  els.tugFill.style.transform = `scaleX(${ratio.toFixed(4)})`;
  els.tugAisurLabel.textContent = `Айсур · ${summary.aisurPct}%`;
  els.tugKolyaLabel.textContent = `Коля · ${summary.kolyaPct}%`;

  // Кнопка отмены последнего добавленного матча (по created_at, а не по дате игры)
  const lastMatch = getLastAddedMatch(state.matches);
  els.undoBtn.disabled = !lastMatch || state.busy;
  if (lastMatch) {
    els.undoBtn.textContent = `Отменить (${PLAYERS[lastMatch.winner].name}, ${formatMatchDate(lastMatch.played_at)})`;
  } else {
    els.undoBtn.textContent = 'Отменить последнюю';
  }

  // Стрики (текущая серия — по общей хронологии, рекорды и темп — по выбранному периоду)
  els.currentStreakValue.classList.remove('metric-card__value_side_aisur', 'metric-card__value_side_kolya');
  if (allSummary.currentStreak) {
    const p = PLAYERS[allSummary.currentStreak.player];
    const c = allSummary.currentStreak.count;
    els.currentStreakValue.textContent = `🔥 ${p.name}: ${c}`;
    els.currentStreakValue.classList.add(
      allSummary.currentStreak.player === 'aisur'
        ? 'metric-card__value_side_aisur'
        : 'metric-card__value_side_kolya'
    );
    els.currentStreakSub.textContent = `${c} ${pluralize(c, 'победа', 'победы', 'побед')} подряд (общая)`;
  } else {
    els.currentStreakValue.textContent = '—';
    els.currentStreakSub.textContent = 'Нет партий';
  }

  els.bestAisurStreak.textContent = String(summary.bestAisurStreak);
  els.bestKolyaStreak.textContent = String(summary.bestKolyaStreak);
  els.avgPerDayValue.textContent = summary.avgPerDay;
  els.daysPlayedSub.textContent = `${summary.daysPlayed} ${pluralize(summary.daysPlayed, 'игровой день', 'игровых дня', 'игровых дней')}`;

  // Табы архива
  els.archiveTabs.forEach((tab) => {
    const active = tab.dataset.archive === state.archiveGroup;
    tab.classList.toggle('segmented__item_active', active);
    tab.setAttribute('aria-selected', String(active));
  });

  renderChart(summary.leadSeries);
  renderArchive();
  renderHistory(summary.ordered);
}

function syncTodayDate(force = false) {
  const freshToday = getTodayWorkDate();
  const dayChanged = freshToday !== state.lastKnownToday;

  if (dayChanged) {
    const prevWeek = getWeekStartIso(state.lastKnownToday);
    const prevMonth = getMonthKey(state.lastKnownToday);
    state.lastKnownToday = freshToday;
    state.dateAutoSync = true;
    if (state.selectedWeek === prevWeek) {
      state.selectedWeek = getWeekStartIso(freshToday);
    }
    if (state.selectedMonth === prevMonth) {
      state.selectedMonth = getMonthKey(freshToday);
    }
  }

  if (force || state.dateAutoSync || !els.matchDateInput.value) {
    els.matchDateInput.value = freshToday;
    state.dateAutoSync = true;
  }

  if (dayChanged) {
    render();
  }
}

async function refreshData(silent = false) {
  syncTodayDate();
  try {
    state.busy = true;
    const { mode, matches } = await loadMatches();
    state.storageMode = mode;
    state.matches = matches;
    setStorageBadge(mode);
    render();
    if (!silent) {
      showToast(mode === 'supabase' ? 'Данные обновлены из Supabase' : 'Локальные данные обновлены');
    }
  } catch (err) {
    console.error(err);
    setStorageBadge('local', 'Ошибка Supabase');
    showToast(`Ошибка загрузки: ${err.message}`);
  } finally {
    state.busy = false;
    render();
  }
}

async function handleRecordWin(winner) {
  if (state.busy) return;
  syncTodayDate();
  const playedAt = els.matchDateInput.value || getTodayWorkDate();

  try {
    state.busy = true;
    els.winAisurBtn.disabled = true;
    els.winKolyaBtn.disabled = true;

    const created = await addMatch(winner, playedAt);
    state.matches.push(created);

    // Если добавлен матч в другой период — переключаемся на него, чтобы сразу видеть счёт
    if (state.periodType === 'week') {
      state.selectedWeek = getWeekStartIso(playedAt);
    } else if (state.periodType === 'month') {
      state.selectedMonth = getMonthKey(playedAt);
    }

    render();
    bumpScoreElement(winner === 'aisur' ? els.aisurScore : els.kolyaScore);
    showToast(`Записано: победа ${PLAYERS[winner].genitive} (${formatMatchDate(playedAt)})`);
    syncTodayDate(true);
  } catch (err) {
    console.error(err);
    showToast(`Не удалось сохранить: ${err.message}`);
  } finally {
    state.busy = false;
    els.winAisurBtn.disabled = false;
    els.winKolyaBtn.disabled = false;
    render();
  }
}

async function handleDeleteMatch(id) {
  if (state.busy || !id) return;
  try {
    state.busy = true;
    await deleteMatch(id);
    state.matches = state.matches.filter((m) => m.id !== id);
    render();
    showToast('Партия удалена');
  } catch (err) {
    console.error(err);
    showToast(`Ошибка удаления: ${err.message}`);
  } finally {
    state.busy = false;
    render();
  }
}

async function handleUndoLast() {
  const last = getLastAddedMatch(state.matches);
  if (!last) return;
  await handleDeleteMatch(last.id);
}

function openSettingsModal() {
  const cfg = getActiveSupabaseConfig();
  els.sbUrlInput.value = cfg ? cfg.url : '';
  els.sbKeyInput.value = cfg ? cfg.anonKey : '';
  els.sbStatusMsg.textContent = cfg
    ? `Активно подключение (источник: ${cfg.source === 'config' ? 'config.js' : 'браузер'})`
    : 'Сейчас включён локальный режим (localStorage).';
  els.sbStatusMsg.className = 'modal__status';
  els.settingsModal.hidden = false;
  els.settingsModal.classList.remove('modal_hidden');
}

function closeSettingsModal() {
  els.settingsModal.hidden = true;
  els.settingsModal.classList.add('modal_hidden');
}

async function handleSaveSupabase() {
  const url = els.sbUrlInput.value.trim();
  const key = els.sbKeyInput.value.trim();
  if (!url || !key) {
    els.sbStatusMsg.textContent = 'Заполните оба поля: URL и anon key.';
    els.sbStatusMsg.className = 'modal__status modal__status_type_error';
    return;
  }

  els.sbStatusMsg.textContent = 'Проверяем подключение...';
  els.sbStatusMsg.className = 'modal__status';
  els.saveSupabaseBtn.disabled = true;

  try {
    await testSupabaseConnection(url, key);
    saveLocalSupabaseConfig(url, key);
    els.sbStatusMsg.textContent = 'Подключение успешно! Данные загружаются...';
    els.sbStatusMsg.className = 'modal__status modal__status_type_ok';
    await refreshData(true);
    closeSettingsModal();
    showToast('Supabase подключён');
  } catch (err) {
    els.sbStatusMsg.textContent = `Не удалось подключиться: ${err.message}`;
    els.sbStatusMsg.className = 'modal__status modal__status_type_error';
  } finally {
    els.saveSupabaseBtn.disabled = false;
  }
}

function handleExportJson() {
  const blob = new Blob([JSON.stringify(state.matches, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `foosball-backup-${getTodayWorkDate()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Бэкап JSON скачан');
}

function bindEvents() {
  syncTodayDate(true);

  els.matchDateInput.addEventListener('change', () => {
    const freshToday = getTodayWorkDate();
    if (!els.matchDateInput.value) {
      syncTodayDate(true);
      return;
    }
    state.dateAutoSync = els.matchDateInput.value === freshToday;
  });

  window.addEventListener('focus', () => syncTodayDate());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) syncTodayDate();
  });
  setInterval(() => syncTodayDate(), 60_000);

  els.winAisurBtn.addEventListener('click', () => handleRecordWin('aisur'));
  els.winKolyaBtn.addEventListener('click', () => handleRecordWin('kolya'));
  els.undoBtn.addEventListener('click', handleUndoLast);
  els.refreshBtn.addEventListener('click', () => refreshData(false));

  els.periodTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      state.periodType = tab.dataset.period;
      render();
    });
  });

  els.prevPeriodBtn.addEventListener('click', () => {
    if (state.periodType === 'week') {
      state.selectedWeek = shiftWeekIso(state.selectedWeek, -1);
    } else if (state.periodType === 'month') {
      state.selectedMonth = shiftMonthKey(state.selectedMonth, -1);
    }
    render();
  });

  els.nextPeriodBtn.addEventListener('click', () => {
    if (state.periodType === 'week') {
      state.selectedWeek = shiftWeekIso(state.selectedWeek, 1);
    } else if (state.periodType === 'month') {
      state.selectedMonth = shiftMonthKey(state.selectedMonth, 1);
    }
    render();
  });

  els.todayPeriodBtn.addEventListener('click', () => {
    const today = getTodayWorkDate();
    state.selectedWeek = getWeekStartIso(today);
    state.selectedMonth = getMonthKey(today);
    render();
  });

  els.archiveTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      state.archiveGroup = tab.dataset.archive;
      render();
    });
  });

  els.archiveList.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-jump-key]');
    if (!btn) return;
    const type = btn.dataset.jumpType;
    const key = btn.dataset.jumpKey;
    state.periodType = type;
    if (type === 'week') state.selectedWeek = key;
    if (type === 'month') state.selectedMonth = key;
    render();
  });

  els.historyList.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-delete-id]');
    if (!btn) return;
    handleDeleteMatch(btn.dataset.deleteId);
  });

  // Модалка
  els.settingsBtn.addEventListener('click', openSettingsModal);
  els.closeSettingsBtn.addEventListener('click', closeSettingsModal);
  els.modalBackdrop.addEventListener('click', closeSettingsModal);
  els.saveSupabaseBtn.addEventListener('click', handleSaveSupabase);

  els.disconnectSupabaseBtn.addEventListener('click', async () => {
    saveLocalSupabaseConfig('', '');
    await refreshData(true);
    closeSettingsModal();
    showToast('Переключено на локальный режим');
  });

  els.exportJsonBtn.addEventListener('click', handleExportJson);
  els.resetLocalBtn.addEventListener('click', async () => {
    resetLocalSeedData();
    await refreshData(true);
    closeSettingsModal();
    showToast('Локальные данные сброшены к стартовому счёту 14 : 10');
  });

  // Горячие клавиши для офисного ПК
  document.addEventListener('keydown', (event) => {
    if (!els.settingsModal.hidden) {
      if (event.key === 'Escape') closeSettingsModal();
      return;
    }
    const tag = event.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if (event.key === '1') {
      handleRecordWin('aisur');
    } else if (event.key === '2') {
      handleRecordWin('kolya');
    } else if (event.key.toLowerCase() === 'z' || event.key.toLowerCase() === 'я') {
      handleUndoLast();
    }
  });
}

bindEvents();
refreshData(true);

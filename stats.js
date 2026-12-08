const MONTHS_GENITIVE = [
  'янв', 'фев', 'мар', 'апр', 'май', 'июн',
  'июл', 'авг', 'сен', 'окт', 'ноя', 'дек',
];

const MONTHS_NOMINATIVE = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];

const WEEKDAYS_SHORT = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

export const PLAYERS = {
  aisur: { id: 'aisur', name: 'Айсур', genitive: 'Айсура' },
  kolya: { id: 'kolya', name: 'Коля', genitive: 'Коли' },
};

export function toIsoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function getTodayWorkDate() {
  const now = new Date();
  const day = now.getDay();
  // Если выходной (сб/вс), предлагаем пятницу текущей рабочей недели
  if (day === 6) {
    now.setDate(now.getDate() - 1);
  } else if (day === 0) {
    now.setDate(now.getDate() - 2);
  }
  return toIsoDate(now);
}

/**
 * Возвращает ISO-дату понедельника классической недели для заданной даты.
 * Рабочая неделя считается с понедельника по пятницу (Пн–Пт).
 */
export function getWeekStartIso(isoDate) {
  const d = parseIsoDate(isoDate);
  const day = d.getDay(); // 0=Вс, 1=Пн, ..., 6=Сб
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return toIsoDate(d);
}

export function getWeekEndFridayIso(weekStartIso) {
  const d = parseIsoDate(weekStartIso);
  d.setDate(d.getDate() + 4); // Пн + 4 = Пт
  return toIsoDate(d);
}

export function shiftWeekIso(weekStartIso, deltaWeeks) {
  const d = parseIsoDate(weekStartIso);
  d.setDate(d.getDate() + deltaWeeks * 7);
  return toIsoDate(d);
}

export function getMonthKey(isoDate) {
  return isoDate.slice(0, 7); // YYYY-MM
}

export function shiftMonthKey(monthKey, deltaMonths) {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + deltaMonths, 1, 12, 0, 0, 0);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatWorkWeekLabel(weekStartIso) {
  const mon = parseIsoDate(weekStartIso);
  const fri = parseIsoDate(getWeekEndFridayIso(weekStartIso));
  const sameMonth = mon.getMonth() === fri.getMonth();
  const sameYear = mon.getFullYear() === fri.getFullYear();

  if (sameMonth && sameYear) {
    return `${mon.getDate()} – ${fri.getDate()} ${MONTHS_GENITIVE[fri.getMonth()]} ${fri.getFullYear()}`;
  }
  if (sameYear) {
    return `${mon.getDate()} ${MONTHS_GENITIVE[mon.getMonth()]} – ${fri.getDate()} ${MONTHS_GENITIVE[fri.getMonth()]} ${fri.getFullYear()}`;
  }
  return `${mon.getDate()} ${MONTHS_GENITIVE[mon.getMonth()]} ${mon.getFullYear()} – ${fri.getDate()} ${MONTHS_GENITIVE[fri.getMonth()]} ${fri.getFullYear()}`;
}

export function formatMonthLabel(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  return `${MONTHS_NOMINATIVE[m - 1]} ${y}`;
}

export function formatMatchDate(isoDate) {
  const d = parseIsoDate(isoDate);
  const weekday = WEEKDAYS_SHORT[d.getDay()];
  return `${weekday}, ${d.getDate()} ${MONTHS_GENITIVE[d.getMonth()]}`;
}

export function sortMatchesChronologically(matches) {
  return [...matches].sort((a, b) => {
    if (a.played_at !== b.played_at) {
      return a.played_at < b.played_at ? -1 : 1;
    }
    const ca = a.created_at || '';
    const cb = b.created_at || '';
    if (ca !== cb) {
      return ca < cb ? -1 : 1;
    }
    return String(a.id).localeCompare(String(b.id));
  });
}

export function filterMatchesByPeriod(matches, periodType, periodKey) {
  if (periodType === 'all') {
    return matches;
  }
  if (periodType === 'week') {
    return matches.filter((m) => getWeekStartIso(m.played_at) === periodKey);
  }
  if (periodType === 'month') {
    return matches.filter((m) => getMonthKey(m.played_at) === periodKey);
  }
  return matches;
}

export function computeSummary(matches) {
  const ordered = sortMatchesChronologically(matches);
  let aisur = 0;
  let kolya = 0;

  let currentStreakPlayer = null;
  let currentStreakCount = 0;
  let bestAisurStreak = 0;
  let bestKolyaStreak = 0;

  const uniqueDays = new Set();
  const leadSeries = [{ index: 0, diff: 0, label: 'Старт', winner: null }];

  ordered.forEach((match, idx) => {
    uniqueDays.add(match.played_at);
    if (match.winner === 'aisur') {
      aisur += 1;
    } else {
      kolya += 1;
    }

    if (match.winner === currentStreakPlayer) {
      currentStreakCount += 1;
    } else {
      currentStreakPlayer = match.winner;
      currentStreakCount = 1;
    }

    if (currentStreakPlayer === 'aisur' && currentStreakCount > bestAisurStreak) {
      bestAisurStreak = currentStreakCount;
    }
    if (currentStreakPlayer === 'kolya' && currentStreakCount > bestKolyaStreak) {
      bestKolyaStreak = currentStreakCount;
    }

    leadSeries.push({
      index: idx + 1,
      diff: aisur - kolya,
      label: formatMatchDate(match.played_at),
      winner: match.winner,
      score: `${aisur} : ${kolya}`,
    });
  });

  const total = aisur + kolya;
  const aisurPct = total > 0 ? Math.round((aisur / total) * 100) : 50;
  const kolyaPct = total > 0 ? 100 - aisurPct : 50;
  const avgPerDay = uniqueDays.size > 0 ? (total / uniqueDays.size).toFixed(1) : '0.0';

  return {
    aisur,
    kolya,
    total,
    diff: aisur - kolya,
    aisurPct,
    kolyaPct,
    daysPlayed: uniqueDays.size,
    avgPerDay,
    currentStreak: currentStreakPlayer
      ? { player: currentStreakPlayer, count: currentStreakCount }
      : null,
    bestAisurStreak,
    bestKolyaStreak,
    leadSeries,
    ordered,
  };
}

export function buildPeriodArchive(matches, groupBy) {
  const map = new Map();
  for (const m of matches) {
    const key = groupBy === 'week' ? getWeekStartIso(m.played_at) : getMonthKey(m.played_at);
    if (!map.has(key)) {
      map.set(key, { key, aisur: 0, kolya: 0, total: 0 });
    }
    const row = map.get(key);
    if (m.winner === 'aisur') row.aisur += 1;
    else row.kolya += 1;
    row.total += 1;
  }

  return Array.from(map.values())
    .sort((a, b) => (a.key < b.key ? 1 : -1))
    .map((row) => ({
      ...row,
      label: groupBy === 'week' ? formatWorkWeekLabel(row.key) : formatMonthLabel(row.key),
      leader: row.aisur > row.kolya ? 'aisur' : row.kolya > row.aisur ? 'kolya' : 'draw',
    }));
}

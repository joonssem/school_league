import type { DoublesMatch, DoublesSession, League, Student } from '../types/league';

export const DOUBLES_COURTS = 3;
export const DOUBLES_TARGET = 2;
const PLAYERS_PER_COURT = 4;

export function getDoublesSession(league: League): DoublesSession {
  return league.doubles ?? { round: 0, absentStudentIds: league.absentStudentIds, matches: [] };
}

export function getDoublesAppearances(matches: DoublesMatch[]) {
  const appearances = new Map<string, { count: number; lastRound: number }>();
  for (const match of matches) {
    if (!match.score) continue;
    for (const id of [...match.teamA, ...match.teamB]) {
      const previous = appearances.get(id);
      appearances.set(id, {
        count: (previous?.count ?? 0) + 1,
        lastRound: Math.max(previous?.lastRound ?? 0, match.round)
      });
    }
  }
  return appearances;
}

export function getDoublesAvailability(students: Student[], session: DoublesSession) {
  const pending = session.matches.filter(match => !match.score);
  const occupiedCourts = new Set(pending.map(match => match.courtNumber));
  const playingIds = new Set(pending.flatMap(match => [...match.teamA, ...match.teamB]));
  const absent = new Set(session.absentStudentIds);
  const present = students.filter(student => !absent.has(student.id));
  return {
    present,
    waiting: present.filter(student => !playingIds.has(student.id)),
    playingIds,
    freeCourts: Array.from({ length: DOUBLES_COURTS }, (_, index) => index + 1)
      .filter(court => !occupiedCourts.has(court))
  };
}

type Pair = [number, number];
type Court = [Pair, Pair];
type Cost = [partnerRepeats: number, rpGap: number, opponentRepeats: number];
type Arrangement = { courts: Court[]; cost: Cost };

function compareCost(a: Cost, b: Cost) {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

function pairKey(first: string, second: string) {
  return JSON.stringify(first < second ? [first, second] : [second, first]);
}

function arrangeCourts(players: Student[], matches: DoublesMatch[]): Court[] {
  const partners = new Map<string, number>();
  const opponents = new Map<string, number>();
  const increment = (counts: Map<string, number>, first: string, second: string) => {
    const key = pairKey(first, second);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };

  for (const { teamA, teamB, score } of matches) {
    if (!score) continue;
    increment(partners, ...teamA);
    increment(partners, ...teamB);
    for (const a of teamA) {
      for (const b of teamB) increment(opponents, a, b);
    }
  }

  const partnerCounts = players.map(a => players.map(b => partners.get(pairKey(a.id, b.id)) ?? 0));
  const opponentCounts = players.map(a => players.map(b => opponents.get(pairKey(a.id, b.id)) ?? 0));
  const memo = new Map<number, Arrangement>([[0, { courts: [], cost: [0, 0, 0] }]]);

  // Solve each remaining set once. A wave uses at most twelve students.
  function bestFor(mask: number): Arrangement {
    const saved = memo.get(mask);
    if (saved) return saved;
    const remaining = players.flatMap((_, index) => mask & (1 << index) ? [index] : []);
    const [first] = remaining;
    let best: Arrangement | undefined;

    for (let i = 1; i < remaining.length; i++) {
      const second = remaining[i];
      for (let j = i + 1; j < remaining.length; j++) {
        const third = remaining[j];
        for (let k = j + 1; k < remaining.length; k++) {
          const fourth = remaining[k];
          const rest = bestFor(mask ^ (1 << first) ^ (1 << second) ^ (1 << third) ^ (1 << fourth));
          const pairings: Court[] = [
            [[first, second], [third, fourth]],
            [[first, third], [second, fourth]],
            [[first, fourth], [second, third]]
          ];
          for (const court of pairings) {
            const [[a, b], [c, d]] = court;
            const cost: Cost = [
              rest.cost[0] + partnerCounts[a][b] + partnerCounts[c][d],
              rest.cost[1] + Math.abs(players[a].rp + players[b].rp - players[c].rp - players[d].rp),
              rest.cost[2] + opponentCounts[a][c] + opponentCounts[a][d] + opponentCounts[b][c] + opponentCounts[b][d]
            ];
            if (!best || compareCost(cost, best.cost) < 0) {
              best = { courts: [court, ...rest.courts], cost };
            }
          }
        }
      }
    }
    const arrangement = best!;
    memo.set(mask, arrangement);
    return arrangement;
  }

  return bestFor((1 << players.length) - 1).courts;
}

export function scheduleDoublesMatches(league: League, selectedCourt?: number): DoublesSession {
  const session = getDoublesSession(league);
  const { freeCourts, waiting, present, playingIds } = getDoublesAvailability(league.students, session);
  const courts = selectedCourt === undefined ? freeCourts : freeCourts.filter(court => court === selectedCourt);
  if (!courts.length || waiting.length < PLAYERS_PER_COURT) return session;
  const appearances = getDoublesAppearances(session.matches);
  const count = (id: string) => appearances.get(id)?.count ?? 0;
  const lastRound = (id: string) => appearances.get(id)?.lastRound ?? 0;
  const remainingStarts = present.reduce((total, student) => {
    const scheduled = playingIds.has(student.id) ? 1 : 0;
    return total + Math.max(0, DOUBLES_TARGET - count(student.id) - scheduled);
  }, 0);
  const courtCount = Math.min(
    courts.length,
    Math.floor(waiting.length / PLAYERS_PER_COURT),
    remainingStarts ? Math.ceil(remainingStarts / PLAYERS_PER_COURT) : courts.length
  );

  waiting.sort((a, b) => count(a.id) - count(b.id) || lastRound(a.id) - lastRound(b.id));
  const players = waiting.slice(0, courtCount * PLAYERS_PER_COURT);
  const round = session.round + 1;
  const scheduled = arrangeCourts(players, session.matches).map(([a, b], index): DoublesMatch => ({
    id: `doubles_${round}_${courts[index]}`,
    round,
    courtNumber: courts[index],
    teamA: [players[a[0]].id, players[a[1]].id],
    teamB: [players[b[0]].id, players[b[1]].id]
  }));

  return { ...session, round, matches: [...session.matches, ...scheduled] };
}

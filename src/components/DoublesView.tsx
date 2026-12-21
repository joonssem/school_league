import { useState } from 'react';
import { useLeague } from '../context/LeagueContext';
import type { DoublesMatch, DoublesScore } from '../types/league';
import { DOUBLES_COURTS, DOUBLES_TARGET, getDoublesAppearances, getDoublesSession, scheduleDoublesRound } from '../utils/doublesEngine';
import { ScoreEntryModal } from './ScoreEntryModal';

export function DoublesView() {
  const { league, updateDoubles } = useLeague();
  const [scoringId, setScoringId] = useState<string | null>(null);
  const session = getDoublesSession(league);
  const absent = new Set(session.absentStudentIds);
  const present = league.students.filter(student => !absent.has(student.id));
  const studentsById = new Map(league.students.map(student => [student.id, student]));
  const appearances = getDoublesAppearances(session.matches);
  const current = session.matches.filter(match => match.round === session.round);
  const history = session.matches.filter(match => match.round < session.round && match.score).reverse();
  const pending = current.filter(match => !match.score).length;
  const scoringMatch = session.matches.find(match => match.id === scoringId);
  const reachedGoal = present.filter(student => (appearances.get(student.id)?.count ?? 0) >= DOUBLES_TARGET).length;
  const scheduledIds = new Set(current.flatMap(match => [...match.teamA, ...match.teamB]));
  const resting = present.filter(student => !scheduledIds.has(student.id));

  const studentLabel = (id: string) => {
    const student = studentsById.get(id);
    return student ? `${student.studentNum}번 ${student.name}` : '명단에 없는 학생';
  };

  const toggleAbsent = (studentId: string) => {
    updateDoubles(latest => {
      const doubles = getDoublesSession(latest);
      if (doubles.matches.some(match => !match.score)) return doubles;
      const absentStudentIds = doubles.absentStudentIds.includes(studentId)
        ? doubles.absentStudentIds.filter(id => id !== studentId)
        : [...doubles.absentStudentIds, studentId];
      return { ...doubles, absentStudentIds };
    });
  };

  const cancelMatch = (id: string) => {
    updateDoubles(latest => {
      const doubles = getDoublesSession(latest);
      return { ...doubles, matches: doubles.matches.filter(match => match.id !== id || match.score) };
    });
  };

  const saveScore = (id: string, score: DoublesScore) => {
    updateDoubles(latest => {
      const doubles = getDoublesSession(latest);
      return { ...doubles, matches: doubles.matches.map(match => match.id === id ? { ...match, score } : match) };
    });
  };

  const renderMatch = (match: DoublesMatch) => (
    <article key={match.id} className="rounded-2xl border border-[#EAD9BE] bg-[#FFFDF8] p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-bold">{match.round}차례 · 코트 {match.courtNumber}</h3>
        <span className="text-sm font-bold tabular-nums text-[#7A6A56]">
          {match.score ? `${match.score.teamA} : ${match.score.teamB}` : '경기 대기'}
        </span>
      </div>
      <div className="my-3 grid grid-cols-2 gap-2">
        {[match.teamA, match.teamB].map((team, index) => (
          <div key={team[0]} className={`rounded-xl p-2.5 text-sm ${index === 0 ? 'bg-[#FBEEDA]' : 'bg-[#E1F6EF]'}`}>
            <div className="mb-1 font-bold">{index === 0 ? 'A팀' : 'B팀'}</div>
            {team.map(id => <div key={id}>{studentLabel(id)}</div>)}
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          aria-label={`${match.round}차례 코트 ${match.courtNumber} ${match.score ? '점수 수정' : '점수 입력'}`}
          onClick={() => setScoringId(match.id)}
          className="touch-btn min-h-11 flex-1 rounded-xl bg-[#2E2A26] px-3 text-sm font-bold text-white"
        >
          {match.score ? '점수 수정' : '점수 입력'}
        </button>
        {!match.score && (
          <button
            type="button"
            aria-label={`${match.round}차례 코트 ${match.courtNumber} 대진 취소`}
            onClick={() => cancelMatch(match.id)}
            className="touch-btn min-h-11 rounded-xl border border-[#EAD9BE] px-3 text-sm text-[#7A6A56]"
          >
            대진 취소
          </button>
        )}
      </div>
    </article>
  );

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#EAD9BE] bg-[#FFFDF8] p-5">
        <div>
          <h1 className="font-hand text-3xl font-bold">배드민턴 복식</h1>
          <p className="text-sm text-[#7A6A56]">코트 {DOUBLES_COURTS}면 · 출석 {present.length}명 · {DOUBLES_TARGET}경기 출전 {reachedGoal}/{present.length}명</p>
        </div>
        <button
          type="button"
          disabled={pending > 0 || present.length < 4}
          onClick={() => updateDoubles(scheduleDoublesRound)}
          className="touch-btn min-h-12 rounded-xl bg-[#F2A33C] px-4 font-bold text-[#2E2A26] disabled:opacity-50"
        >
          {session.round === 0 ? '첫 대진 편성' : `${session.round + 1}차례 대진 편성`}
        </button>
        <p className="w-full text-sm text-[#7A6A56]" aria-live="polite">
          {pending > 0
            ? `진행 중인 ${pending}경기의 점수를 입력하거나 대진을 취소하면 다음 차례를 편성할 수 있습니다.`
            : present.length < 4
              ? '복식 대진을 편성하려면 출석 학생이 4명 이상 필요합니다.'
              : '출전 횟수가 적은 학생부터 배정하고, 파트너가 겹치지 않도록 단식 RP로 팀 균형을 맞춥니다.'}
        </p>
      </section>

      {session.round > 0 && (
        <section className="space-y-3" aria-label="현재 복식 대진">
          <h2 className="font-hand text-2xl font-bold">{session.round}차례 대진</h2>
          <div className="grid gap-3 md:grid-cols-3">{current.map(renderMatch)}</div>
          {resting.length > 0 && (
            <p className="rounded-xl bg-[#FBEEDA] p-3 text-sm">
              <strong>이번 차례 대기 · {resting.length}명</strong> {resting.map(student => studentLabel(student.id)).join(', ')}
            </p>
          )}
        </section>
      )}

      <details className="rounded-3xl border border-[#EAD9BE] bg-[#FFFDF8] px-4" open={session.round === 0 ? true : undefined}>
        <summary className="cursor-pointer py-3 font-bold">복식 출결 및 출전 횟수</summary>
        <div className="grid grid-cols-2 gap-2 pb-4 sm:grid-cols-3 lg:grid-cols-4">
          {league.students.map(student => (
            <button
              key={student.id}
              type="button"
              aria-label={`${studentLabel(student.id)} 결석 표시`}
              aria-pressed={absent.has(student.id)}
              disabled={pending > 0}
              onClick={() => toggleAbsent(student.id)}
              className={`touch-btn flex min-h-11 items-center justify-between gap-1 rounded-xl border px-2.5 py-2 text-left text-sm ${
                absent.has(student.id) ? 'border-stone-300 bg-stone-100 text-stone-700' : 'border-[#A2E2CD] bg-[#E1F6EF]'
              }`}
            >
              <span>{studentLabel(student.id)}</span>
              <span className="shrink-0 text-xs">{absent.has(student.id) ? '결석' : `${appearances.get(student.id)?.count ?? 0}경기`}</span>
            </button>
          ))}
        </div>
      </details>

      {history.length > 0 && (
        <details className="rounded-3xl border border-[#EAD9BE] bg-[#FFFDF8] px-4">
          <summary className="cursor-pointer py-3 font-bold">이전 복식 결과 · {history.length}경기</summary>
          <div className="grid gap-3 pb-4 md:grid-cols-3">{history.map(renderMatch)}</div>
        </details>
      )}

      {scoringMatch && (
        <ScoreEntryModal
          key={scoringMatch.id}
          queueItem={scoringMatch}
          initialScore={scoringMatch.score}
          onSaveScore={score => saveScore(scoringMatch.id, score)}
          onClose={() => setScoringId(null)}
        />
      )}
    </div>
  );
}

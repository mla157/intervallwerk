export interface FeedbackSignal {
  completion: 'full' | 'partial' | 'missed';
  rpe: number;
  feel: 'good' | 'ok' | 'bad';
  pain?: boolean;
}

export interface FeedbackEffect {
  progression: 'advance' | 'hold' | 'reduce';
  blockIntensity: boolean;
  reason: string;
}

/** Deterministic rules that turn a 15-second post-workout survey into progression guidance. */
export function feedbackEffect(feedback: FeedbackSignal | undefined | null): FeedbackEffect {
  if (!feedback) {
    return { progression: 'hold', blockIntensity: false, reason: 'No feedback yet — hold progression at the current level until the athlete reports how it felt.' };
  }
  const rpe = Number.isFinite(feedback.rpe) ? Math.max(1, Math.min(10, Math.round(feedback.rpe))) : 6;
  if (feedback.pain) {
    return { progression: 'reduce', blockIntensity: true, reason: 'Pain or niggle reported — remove intensity for this sport until symptoms settle and the athlete marks it resolved.' };
  }
  if (feedback.completion === 'missed') {
    return feedback.feel === 'bad' || rpe >= 8
      ? { progression: 'reduce', blockIntensity: false, reason: 'Session missed and felt hard/unwell — reduce the next progression step and re-check readiness rather than making up volume.' }
      : { progression: 'hold', blockIntensity: false, reason: 'Session missed — hold progression; do not cram a make-up session into the week.' };
  }
  if (feedback.feel === 'bad' || rpe >= 9) {
    return { progression: 'reduce', blockIntensity: false, reason: `Very hard or poor-feeling session (RPE ${rpe}) — reduce the next progression step and verify recovery, heat and fueling.` };
  }
  if (feedback.completion === 'partial' || rpe >= 8) {
    return { progression: 'hold', blockIntensity: false, reason: `Incomplete or very demanding session (RPE ${rpe}) — hold the current progression until it is completed comfortably.` };
  }
  if (feedback.completion === 'full' && feedback.feel === 'good' && rpe <= 6) {
    return { progression: 'advance', blockIntensity: false, reason: 'Completed fully, felt good and RPE was controlled — a small progression step is reasonable if readiness stays green.' };
  }
  return { progression: 'hold', blockIntensity: false, reason: 'Session completed as expected — maintain the current progression and keep building consistency.' };
}

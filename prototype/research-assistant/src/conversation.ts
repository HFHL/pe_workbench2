import type { Dialogue, Finding, Project, State, Turn } from './types.ts'

type Message = { id: string; at: number } & (
  | { dialogue: Dialogue }
  | { finding: Finding }
  | { project: Project; turn: Turn }
)

// Study responses are also recorded in their company's history. Display them once,
// preserving the richer findings and the original project of every direct reply.
export function conversation(state: State): Message[] {
  const findings = state.entries ?? []
  const messages: Message[] = findings
    .filter((f) => !f.demo)
    .map((finding) => ({
      id: finding.id,
      at: finding.at,
      finding,
    }))
  for (const dialogue of state.dialogue ?? []) messages.push({ id: dialogue.id, at: dialogue.at, dialogue })
  for (const project of state.projects) {
    for (const [i, turn] of project.turns.entries()) {
      if (turn.action === 'notes') continue
      if (
        turn.findingId
          ? findings.some((f) => f.id === turn.findingId)
          : findings.some(
              (f) =>
                f.owner === project.id &&
                f.question === turn.question &&
                f.answer + (f.gap ? '\n' + f.gap : '') === turn.answer,
            )
      )
        continue
      messages.push({ id: [project.id, turn.at, i].join('/'), at: turn.at, project, turn })
    }
  }
  return messages.sort((a, b) => a.at - b.at)
}

// Context reads, confirmations and edits belong to the dialogue only. They must
// never be fed back into the research engine as evidence or company statements.
export function say(
  state: State,
  question: string,
  answer: string,
  scope?: string,
  ref?: string,
  modelLink?: Dialogue['modelLink'],
): State {
  const message = {
    id: crypto.randomUUID(),
    at: Date.now(),
    question,
    answer,
    scope,
    ref,
    ...(modelLink ? { modelLink } : {}),
  }
  return {
    ...state,
    dialogue: [...(state.personal ? (state.dialogue ?? []) : (state.dialogue ?? []).slice(-79)), message],
  }
}

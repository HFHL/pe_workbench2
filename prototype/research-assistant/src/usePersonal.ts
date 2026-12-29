import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { finishWork, material, pendingWork, personalNotices } from './personal'
import {
  checkedOriginal,
  completeReply,
  prepareReply,
  replySchedule,
  type ReplyProgress,
} from './personalReply'
import { catalogId, originalsFor } from './viewer/originals'
import type { State, Dialogue, PersonalWork, Project } from './types'

async function verifyJob(job: PersonalWork, owner: Project | undefined, signal: AbortSignal) {
  if (job.kind === 'model') {
    const base = owner?.docs.find((doc) => doc.ref === owner.personal?.base)
    if (!owner?.personal?.matched || !base || originalsFor(base)[0]?.id !== catalogId('tx-base')) return false
    await checkedOriginal(base, signal)
    await checkedOriginal(material('tx-book'), signal)
    await checkedOriginal(material('verified-checks'), signal)
  } else {
    await checkedOriginal(material('tx-framework'), signal)
  }
  return true
}

export function usePersonal(
  state: State,
  setState: Dispatch<SetStateAction<State>>,
  open: (message: Dialogue) => void,
) {
  const [progress, setProgress] = useState<ReplyProgress>()
  const turns = state.personal ? state.dialogue : undefined
  const { pending, starts, after } = useMemo(() => replySchedule(turns), [turns])
  const owner = pending && state.projects.find((p) => p.id === pending.owner)
  // A single queue survives navigation and reloads. The captured project is
  // the one that supplied this turn, even if other work finishes meanwhile.
  useEffect(() => {
    if (!pending || !owner) return
    const controller = new AbortController()
    const signal = controller.signal
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    prepareReply(pending, owner, signal, setProgress, { after, reduced }).then(
      ({ answer, trace }) => {
        if (!signal.aborted) setState((s) => completeReply(s, pending.id, answer, trace))
      },
      () => {
        if (!signal.aborted)
          setState((s) => completeReply(s, pending.id, '本次核对未完成，请稍后再试。', undefined))
      },
    )
    return () => controller.abort()
  }, [pending?.id, owner?.id, after, setState])
  const work = pendingWork(state)
  const job = work[0]
  const notices = personalNotices(state)
  const [banner, announce] = useState<Dialogue>()
  const [clock, tick] = useState(Date.now)
  const visit = useRef(open)
  visit.current = open
  // An absolute deadline survives page changes, browser throttling and reloads.
  useEffect(() => {
    if (!job) return
    const controller = new AbortController()
    let busy = false
    const advance = () => {
      const now = Date.now()
      tick(now)
      if (now < job.due || busy) return
      busy = true
      verifyJob(
        job,
        state.projects.find((p) => p.id === job.owner),
        controller.signal,
      )
        .catch(() => false)
        .then((ok) => {
          if (controller.signal.aborted) return
          const at = Date.now()
          setState((s) => finishWork(s, job, at, ok))
        })
    }
    const timer = window.setInterval(advance, 500)
    document.addEventListener('visibilitychange', advance)
    advance()
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', advance)
      controller.abort()
    }
  }, [job?.id, setState])

  const last = notices[0]
  const previous = useRef(last?.id)
  useEffect(() => {
    if (previous.current === last?.id) return
    previous.current = last?.id
    if (!last || last.owner !== 'tx') {
      announce(undefined)
      return
    }
    announce(last)
    const timer = window.setTimeout(() => announce(undefined), 6500)
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        const popup = new Notification(last.scope + ' · ' + last.title, { tag: last.id, body: last.answer })
        popup.onclick = () => {
          window.focus()
          visit.current(last)
          popup.close()
        }
      } catch {
        /* Keep in-app delivery on browsers without desktop notifications. */
      }
    }
    return () => window.clearTimeout(timer)
  }, [last?.id])
  return {
    notices,
    work,
    clock,
    banner,
    replyStarts: starts,
    progress: pending?.id === progress?.id ? progress : undefined,
    dismiss: () => announce(undefined),
  }
}

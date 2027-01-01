import { useCountUp } from '../lib/useCountUp'
import { useMotionState } from '../lib/useMotion'

export function CountUp({
  value,
  suffix = '',
  className,
}: {
  value: number
  suffix?: string
  className?: string
}) {
  const motion = useMotionState()
  const shown = useCountUp(value, motion.motionEnabled, 980, suffix === '%')
  return (
    <span className={className}>
      {shown}
      {suffix}
    </span>
  )
}

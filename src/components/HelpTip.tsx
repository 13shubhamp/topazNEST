interface HelpTipProps {
  text: string
}

/** Compact info icon; full text on hover/focus. */
export function HelpTip({ text }: HelpTipProps) {
  return (
    <span className="help-tip" tabIndex={0} aria-label={text}>
      <span className="help-tip-icon" aria-hidden>
        ?
      </span>
      <span className="help-tip-bubble" role="tooltip">
        {text}
      </span>
    </span>
  )
}

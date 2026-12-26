export function assertClosedCodeSpans(text: string) {
  if (text.split('`').length % 2 === 0)
    throw new Error(
      'text ends inside an open code span — looks truncated; finish it or close the span',
    )
}

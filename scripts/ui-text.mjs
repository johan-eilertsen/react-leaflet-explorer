const genericLink = /^(?:les mer|read more|lær mer|learn more|mer informasjon|more information)[.!?]?$/i
export const clickHerePattern = /^(?:klikk her|click here)[.!?]?$/i
const genericError = /\b(?:noe gikk galt|something went wrong)\b/i
const filler = /\b(?:det er viktig å merke seg at|vær oppmerksom på at|gjør oppmerksom på at|vennligst merk at|please note that|it is important to note that)\b/i
const vague = /^(?:dette|her|det|this|here|it|fortsett med dette|continue with this)[.!?]?$/i

export const normalizeText = (text) => text.trim().replace(/\s+/g, ' ')

export function textAdvice(text, action) {
  const value = normalizeText(text)
  if (action && genericLink.test(value)) return 'Name what the link opens or the action reveals / Si hva lenken åpner eller handlingen viser.'
  if (action && /^ok[.!]?$/i.test(value)) return 'Name the outcome if this is more than acknowledgement / Navngi utfallet hvis dette ikke bare er en bekreftelse.'
  if (genericError.test(value)) return 'Check whether the error says what failed and how to recover / Sjekk om feilen forklarer hva som sviktet og veien videre.'
  if (filler.test(value)) return 'Lead with the message or next action / Start med budskapet eller neste handling.'
  if (action && vague.test(value)) return 'Name what the wording refers to / Navngi det teksten viser til.'
}

export const isClickHere = (text) => clickHerePattern.test(normalizeText(text))
export const includesVisibleLabel = (name, visible) => normalizeText(name).toLowerCase().includes(normalizeText(visible).toLowerCase())

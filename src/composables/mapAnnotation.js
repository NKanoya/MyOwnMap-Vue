export function annotationUrl(annotation) {
  const url = typeof annotation.url === 'string' ? annotation.url.trim() : ''
  return url && !/^(?:javascript|data|vbscript):/i.test(url.replace(/[\s\x00-\x1f]/g, '')) ? url : null
}

export function isActionableAnnotation(annotation) {
  return annotation.interactive !== false
    && (Boolean(annotationUrl(annotation)) || typeof annotation.onClick === 'function')
}

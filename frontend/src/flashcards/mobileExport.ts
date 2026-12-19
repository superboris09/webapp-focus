import type { MobileBackup } from './preview'

/** Merge only for export: disjoint SQLite ID namespaces are mapped, FSRS values are untouched. */
export function combineMobileBackups(sources: MobileBackup[], exportedAt: string): MobileBackup {
  const result: MobileBackup = { format:'lernkarten-backup', version:3, exportedAt, decks:[], cards:[], settings:[], schedules:[], reviews:[], studySessions:[], media:[], cardMedia:[] }
  for (const source of sources) {
    const decks = new Map(source.decks.map((row,index) => [row.id, result.decks.length + index + 1]))
    const cards = new Map(source.cards.map((row,index) => [row.id,result.cards.length+index+1]))
    const sessions = new Map(source.studySessions.map((row,index) => [row.id,result.studySessions.length+index+1]))
    const media = new Map<number, number>()
    for (const file of source.media) {
      const existing = result.media.find(row => row.storageName === file.storageName)
      if (existing && existing.dataBase64 !== file.dataBase64) throw new Error('Zwei unterschiedliche Bilddateien haben denselben Speicherfingerprint. Bitte die Focus-Gesamtsicherung verwenden.')
      const target = existing ?? { ...file,id:result.media.length+1 }
      if (!existing) result.media.push(target)
      media.set(file.id,target.id)
    }
    result.decks.push(...source.decks.map(row => ({...row,id:decks.get(row.id)!})))
    result.settings.push(...source.settings.map(row => ({...row,deckId:decks.get(row.deckId)!})))
    for (const card of source.cards) {
      let front = card.front, back = card.back
      for (const link of source.cardMedia.filter(link => link.cardId === card.id)) {
        const from = source.media.find(file => file.id === link.mediaId)!, to = result.media.find(file => file.id === media.get(link.mediaId))!
        if (from.originalName !== to.originalName) {
          const rewrite = (html:string) => html.replace(/(<img\b[^>]*\bsrc\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi,
            (match,prefix,a,b,c) => (a??b??c) === from.originalName ? `${prefix}"${to.originalName}"` : match)
          if(link.side==='front')front=rewrite(front);else back=rewrite(back)
        }
      }
      result.cards.push({...card,id:cards.get(card.id)!,deckId:decks.get(card.deckId)!,front,back})
    }
    result.schedules.push(...source.schedules.map(row => ({...row,cardId:cards.get(row.cardId)!})))
    result.studySessions.push(...source.studySessions.map(row => ({...row,id:sessions.get(row.id)!,deckId:decks.get(row.deckId)!,cardIds:row.cardIds.map(id=>cards.get(id)!)})))
    for (const row of source.reviews) result.reviews.push({...row,id:result.reviews.length+1,cardId:cards.get(row.cardId)!,studySessionId:row.studySessionId==null?null:sessions.get(row.studySessionId)!})
    result.cardMedia.push(...source.cardMedia.map(row=>({...row,cardId:cards.get(row.cardId)!,mediaId:media.get(row.mediaId)!})))
  }
  return result
}

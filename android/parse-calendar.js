import {readAgenda} from '../src/agenda-data.js'

globalThis.parseCalendar = (text, name) => {
  try { return readAgenda(text, new Date(), 21, name) }
  catch { return null }
}

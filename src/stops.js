export const stops = [
  { id: 'wellington', tab: 'Trains', name: 'Wellington', kind: 'rail', lines: ['Brn', 'P'], stops: '41210',
    note: 'Purple Express serves Wellington during weekday rush periods.',
    links: [['Station arrivals', 'https://www.transitchicago.com/traintracker/arrivaltimes/?sid=41210']] },
  { id: 'george', tab: 'Bus 8', name: 'Halsted & George', kind: 'bus', lines: ['8'], stops: '5963,5765',
    links: [['Northbound', busLink(8, 'Northbound', 5963)], ['Southbound', busLink(8, 'Southbound', 5765)]] },
  { id: 'mildred', tab: 'Bus 76', name: 'Diversey & Mildred', kind: 'bus', lines: ['76'], stops: '11029,14896',
    links: [['Eastbound', busLink(76, 'Eastbound', 11029)], ['Westbound', busLink(76, 'Westbound', 14896)]] },
]

export const lines = {
  Brn: { label: 'Brown Line', short: 'Brown', url: 'https://www.transitchicago.com/brownline/' },
  P: { label: 'Purple Line Express', short: 'Purple Express', url: 'https://www.transitchicago.com/purpleline/' },
  8: { label: '8 Halsted', short: '8 Halsted', url: 'https://www.transitchicago.com/bus/8/' },
  76: { label: '76 Diversey', short: '76 Diversey', url: 'https://www.transitchicago.com/bus/76/' },
}

function busLink(route, direction, id) {
  return 'https://www.ctabustracker.com/bustime/wireless/html/eta.jsp?' +
    new URLSearchParams({ route, direction, id, showAllBusses: 'off' })
}

export function boardUrl(stop) {
  const query = new URLSearchParams({ s1: stop.stops, w: '0', size: 'small' })
  if (stop.kind === 'bus') query.set('n1', stop.name)
  return 'https://www.transitchicago.com/diydisplay/?' + query
}

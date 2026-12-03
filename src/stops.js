// The host (android/.../Arrivals.java) polls these stops; this file only shapes the display. Each bus corner has
// one Bus Tracker stop per side of the street, keyed here by stop ID with the direction it serves. The host's
// page fallback reports the direction word instead of the ID, so either one places a bus at its corner.
export const stations = [
  { id: 'wellington', name: 'Wellington', feed: 'trains', routes: ['Brn', 'P'], slots: 6, empty: 'No tracked trains' },
  { id: 'george', name: 'Halsted & George', badge: '8', feed: 'buses', routes: ['8'], slots: 4, empty: 'No tracked buses',
    stops: { 5963: 'northbound', 5765: 'southbound' } },
  { id: 'mildred', name: 'Diversey & Mildred', badge: '76', feed: 'buses', routes: ['76'], slots: 4, empty: 'No tracked buses',
    stops: { 11029: 'eastbound', 14896: 'westbound' } },
]

export const lines = {
  Brn: 'Brown Line',
  P: 'Purple Line',
  8: '#8 Halsted',
  76: '#76 Diversey',
}

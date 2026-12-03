// Stop IDs live with the Skylight host (android/.../Arrivals.java); this file only shapes the display.
export const stations = [
  { id: 'wellington', name: 'Wellington', feed: 'trains', routes: ['Brn', 'P'], slots: 6, empty: 'No tracked trains' },
  { id: 'george', name: 'Halsted & George', badge: '8', feed: 'buses', routes: ['8'], slots: 4, empty: 'No tracked buses' },
  { id: 'mildred', name: 'Diversey & Mildred', badge: '76', feed: 'buses', routes: ['76'], slots: 4, empty: 'No tracked buses' },
]

export const lines = {
  Brn: 'Brown Line',
  P: 'Purple Line',
  8: '#8 Halsted',
  76: '#76 Diversey',
}

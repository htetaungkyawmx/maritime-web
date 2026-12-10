/** How each kind of object looks on the map and in lists. */
export interface Kind {
  name: string;
  icon: string;
  color: string;
}

const KINDS: Record<string, Kind> = {
  life_raft: { name: 'Life raft', icon: '🛟', color: '#ff7a3d' },
  person: { name: 'Person', icon: '🧍', color: '#ff4d6d' },
  capsized_boat: { name: 'Capsized boat', icon: '🚤', color: '#ffd23f' },
  container: { name: 'Container', icon: '📦', color: '#b98cff' },
  oil_spill: { name: 'Oil spill', icon: '🛢️', color: '#ff5fd2' },
  vessel: { name: 'Vessel', icon: '🚢', color: '#7fd4ff' },
  unknown_object: { name: 'Unknown object', icon: '❔', color: '#c9d3df' },
  // behaviour in ships' AIS tracks
  AIS_GAP: { name: 'AIS gap', icon: '📴', color: '#ffb020' },
  LOITERING: { name: 'Loitering at sea', icon: '⏳', color: '#ffd23f' },
  MEETING: { name: 'Meeting at sea', icon: '🔁', color: '#ff7a3d' },
  POSITION_JUMP: { name: 'Impossible position jump', icon: '⚡', color: '#ff4d6d' },
  IDENTITY_CHANGE: { name: 'Changed identity', icon: '🎭', color: '#b98cff' },
  // what a ship did that is not a finding
  PORT_CALL: { name: 'In port', icon: '⚓', color: '#4fd1c5' },
};

export const kind = (label: string): Kind =>
  KINDS[label] ?? { name: label.charAt(0).toUpperCase() + label.slice(1).replaceAll('_', ' '), icon: '🔎', color: '#e6edf5' };

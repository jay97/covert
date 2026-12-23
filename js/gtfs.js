const VARINT = 0;
const FIXED64 = 1;
const BYTES = 2;
const FIXED32 = 5;

const decoder = new TextDecoder();

function* readFields(bytes) {
  let position = 0;

  const readVarint = () => {
    let value = 0;
    let scale = 1;
    let byte;
    do {
      byte = bytes[position++];
      value += (byte & 0x7f) * scale;
      scale *= 128;
    } while (byte & 0x80);
    return value;
  };

  while (position < bytes.length) {
    const key = readVarint();
    const field = Math.floor(key / 8);
    const wireType = key % 8;

    if (wireType === VARINT) {
      yield [field, readVarint()];
    } else if (wireType === BYTES) {
      const length = readVarint();
      yield [field, bytes.subarray(position, position + length)];
      position += length;
    } else if (wireType === FIXED64) {
      position += 8;
    } else if (wireType === FIXED32) {
      position += 4;
    } else {
      throw new Error(`Unsupported wire type ${wireType}`);
    }
  }
}

function readField(bytes, wanted) {
  for (const [field, value] of readFields(bytes)) {
    if (field === wanted) return value;
  }
}

function parseStop(bytes) {
  const { 2: arrival, 3: departure, 4: stop } = Object.fromEntries(readFields(bytes));
  const event = arrival ?? departure;
  return { stop: stop && decoder.decode(stop), time: event && readField(event, 2) };
}

const readText = (bytes, wanted) => {
  const value = readField(bytes, wanted);
  return value ? decoder.decode(value) : '';
};

function parseTrip(bytes) {
  let id = '';
  let route = '';
  const stops = [];
  for (const [field, value] of readFields(bytes)) {
    if (field === 1) {
      id = readText(value, 1);
      route = readText(value, 5);
    } else if (field === 2) {
      stops.push(parseStop(value));
    }
  }
  return { id, route, stops };
}

function parseVehicle(bytes) {
  const trip = readField(bytes, 1);
  return [trip ? readText(trip, 1) : '', readText(bytes, 7)];
}

function stopsAhead(stops, trainLocation) {
  const position = stops.findIndex(({ stop }) => stop === trainLocation);
  return position > 0 ? stops.slice(position) : stops;
}

export function parseArrivals(buffer) {
  const trips = [];
  const trainLocations = new Map();
  for (const [field, entity] of readFields(new Uint8Array(buffer))) {
    if (field !== 2) continue;
    const tripUpdate = readField(entity, 3);
    const vehicle = readField(entity, 4);
    if (tripUpdate) trips.push(parseTrip(tripUpdate));
    if (vehicle) trainLocations.set(...parseVehicle(vehicle));
  }
  return trips
    .flatMap(({ id, route, stops }) => stopsAhead(stops, trainLocations.get(id)).map(stop => ({ route, ...stop })))
    .filter(({ stop, time }) => stop && time);
}

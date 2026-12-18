const endpoints = [
  ["registration", "http://localhost:3001/health"],
  ["allocation", "http://localhost:3002/health"],
  ["scanning", "http://localhost:3003/health"],
];

for (const [name, url] of endpoints) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${name} returned ${response.status}`);
  console.log(`${name}: ok`);
}

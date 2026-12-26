/**
 * Demo data. Fixed ids so the seed is idempotent and the README/tests can refer to users.
 */
export const SEED_USERS = [
  { id: '3f6c2a1e-8b4d-4c7a-9e2f-1a5b6c7d8e01', name: 'Priya Singh', role: 'QUALITY_ENGINEER' },
  { id: '7a1d9e4b-2c3f-4b8a-a6d5-0e9f8a7b6c02', name: 'Rahul Mehta', role: 'SUPERVISOR' },
  // A second engineer, to show that one engineer can't save another's prediction.
  { id: 'c4b8e2f1-5d6a-4e3b-8f7c-9a0b1c2d3e03', name: 'Vikram Rao', role: 'QUALITY_ENGINEER' },
] as const;

export const SEED_BATCHES = [
  { code: 'BATCH-001', productName: 'Steel Bracket — Model X200', productionLine: 'Line 3' },
  { code: 'BATCH-002', productName: 'Aluminium Housing — Model A50', productionLine: 'Line 1' },
  { code: 'BATCH-003', productName: 'Gear Cover — Model G7', productionLine: 'Line 2' },
] as const;

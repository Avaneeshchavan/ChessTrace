import { API_BASE_URL } from '../config/api';
import { fetchService } from '../config/serviceRequest';

export async function saveToVault(token, puzzle) {
  const response = await fetchService(API_BASE_URL, '/api/vault', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(puzzle),
  });
  if (!response.ok) throw new Error('Could not save the puzzle. Please try again.');
}

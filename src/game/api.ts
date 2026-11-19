import axios from 'axios';

// All game API endpoints share the current origin. Credentials for Jev belong
// to that individual decision request, never to this client's defaults.
export const gameApi = axios.create({
  baseURL: '/api/',
  allowAbsoluteUrls: false,
});

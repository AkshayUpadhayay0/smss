import { api } from './index';

/** GET /api/SchoolFeatures/my: the codes of the features the signed-in user's school has open (school from the token). The API refuses a locked call whatever the app shows. */
export const getOpenFeatures = () => api.request<string[]>('/api/SchoolFeatures/my');

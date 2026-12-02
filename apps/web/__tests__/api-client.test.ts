import { ApiError, apiRequest } from '@/services/api-client';

const mockFetch = (status: number, body: unknown) =>
  jest.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body });

describe('apiRequest', () => {
  afterEach(() => jest.restoreAllMocks());

  it('unwraps the success envelope', async () => {
    global.fetch = mockFetch(200, {
      success: true,
      data: [1, 2],
      meta: { page: 1, pageSize: 2, total: 2, totalPages: 1 },
    });
    await expect(apiRequest('/x')).resolves.toEqual({
      data: [1, 2],
      meta: { page: 1, pageSize: 2, total: 2, totalPages: 1 },
    });
  });

  it('throws ApiError with the server code, message and validation details', async () => {
    global.fetch = mockFetch(400, {
      success: false,
      error: {
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: ['areaSqFt must not be less than 50'],
        path: '/x',
        timestamp: '',
      },
    });
    const err = await apiRequest('/x').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
    expect(err.messages).toEqual(['areaSqFt must not be less than 50']);
  });

  it('reports network failures clearly', async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(apiRequest('/x')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });
});

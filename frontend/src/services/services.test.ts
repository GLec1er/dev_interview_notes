import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { answerService } from './answerService';
import { authService } from './authService';
import { categoryService } from './categoryService';
import { companyService } from './companyService';
import { favoriteService } from './favoriteService';
import { feedbackService } from './feedbackService';
import { homeService } from './homeService';
import { questionCompletionService } from './questionCompletionService';
import { questionService } from './questionService';
import { roadmapService } from './roadmapService';
import { userService } from './userService';

const BASE = 'http://localhost:8888/api/v1';

interface Recorded {
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
}
let calls: Recorded[] = [];
let respond: (path: string) => unknown = () => ({});

const server = setupServer(
  http.all(`${BASE}/*`, async ({ request }) => {
    const url = new URL(request.url);
    let body: unknown = null;
    const type = request.headers.get('content-type') ?? '';
    if (type.includes('application/json')) body = await request.json().catch(() => null);
    else if (type.includes('multipart'))
      body = Object.fromEntries((await request.formData()).entries());
    calls.push({
      method: request.method,
      path: url.pathname.replace('/api/v1', ''),
      query: Object.fromEntries(url.searchParams.entries()),
      body,
    });
    return HttpResponse.json(respond(url.pathname.replace('/api/v1', '')) as object);
  }),
);

beforeAll(() => server.listen());
beforeEach(() => {
  calls = [];
  respond = () => ({});
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const last = () => calls[calls.length - 1];

describe('endpoints and payloads', () => {
  it('authService', async () => {
    await authService.register({
      email: 'a@b.co',
      password: 'x',
      first_name: 'A',
      last_name: 'B',
    });
    expect(last()).toMatchObject({ method: 'POST', path: '/auth/register' });
    await authService.login({ email: 'a@b.co', password: 'x' });
    expect(last()).toMatchObject({ method: 'POST', path: '/auth/login' });
    await authService.getCurrentUser();
    expect(last()).toMatchObject({ method: 'GET', path: '/auth/me' });
    await authService.updateProfile({ first_name: 'N' });
    expect(last()).toMatchObject({
      method: 'PUT',
      path: '/auth/me',
      body: { first_name: 'N' },
    });
    await authService.logout();
    expect(last()).toMatchObject({ method: 'POST', path: '/auth/logout' });
    respond = () => 'token';
    expect(await authService.refreshToken()).toBe('token');
    await authService.forgotPassword('a@b.co');
    expect(last().body).toEqual({ email: 'a@b.co' });
    await authService.resetPassword('tok', 'NewPass1!');
    expect(last()).toMatchObject({
      path: '/auth/reset-password',
      body: { token: 'tok', new_password: 'NewPass1!' },
    });
  });

  it('questionService builds the query string', async () => {
    await questionService.getQuestions(2, 20, true, 'easy', 'title', 'asc', 'cat-1', true, false);
    expect(last().path).toBe('/questions/');
    expect(last().query).toMatchObject({
      page_number: '2',
      limit: '20',
      is_published: 'true',
      difficulty: 'easy',
      sort_by: 'title',
      sort_dir: 'asc',
      category_id: 'cat-1',
      exclude_inactive_categories: 'true',
      is_completed: 'false',
    });
    await questionService.getQuestions();
    expect(last().query).toEqual({
      page_number: '1',
      limit: '10',
      sort_by: 'created_at',
      sort_dir: 'desc',
    });
    await questionService.getQuestion('q1');
    await questionService.deleteQuestion('q1');
    expect(last()).toMatchObject({ method: 'DELETE', path: '/questions/q1' });
    await questionService.updateQuestion('q1', { title: 'T' });
    expect(last()).toMatchObject({ method: 'PUT', body: { title: 'T' } });
    await questionService.createQuestion({
      title: 'T',
      slug: 's',
      content: [],
      difficulty: 'easy',
      is_published: true,
      category_id: 'c',
    });
    expect(last()).toMatchObject({ method: 'POST', path: '/questions/' });
  });

  it('categoryService, companyService, userService', async () => {
    await categoryService.getCategories();
    await categoryService.getCategory('c1');
    await categoryService.createCategory({ name: 'N', slug: 's' });
    await categoryService.updateCategory('c1', { name: 'M' });
    await categoryService.deleteCategory('c1');
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'GET /questions/categories/',
      'GET /questions/categories/c1',
      'POST /questions/categories/',
      'PUT /questions/categories/c1',
      'DELETE /questions/categories/c1',
    ]);
    calls = [];
    respond = () => ({ items: [], total: 0, page: 1, page_size: 10 });
    await companyService.getCompanies();
    await companyService.getCompaniesWithQuestions();
    await companyService.getCompany('co1');
    await companyService.createCompany({ name: 'A', slug: 'a' });
    await companyService.updateCompany('co1', { description: 'd' });
    await companyService.deleteCompany('co1');
    await companyService.getCompanyQuestions('co1');
    await companyService.getAllCompanyQuestions('co1');
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(
      expect.arrayContaining([
        'GET /companies/',
        'GET /companies/with-questions',
        'PATCH /companies/co1',
        'DELETE /companies/co1',
        'GET /companies/co1/questions',
      ]),
    );
    calls = [];
    respond = () => ({ items: [], total: 0 });
    await userService.getUsers();
    await userService.getUser('u1');
    await userService.updateUser('u1', { first_name: 'X' });
    await userService.toggleUserActive('u1', false);
    expect(last()).toMatchObject({
      method: 'PATCH',
      path: '/users/u1',
      body: { is_active: false },
    });
    await userService.deleteUser('u1');
    expect(last()).toMatchObject({ method: 'DELETE', path: '/users/u1' });
  });

  it('favorite, completion, home, feedback', async () => {
    await favoriteService.addToFavorites('q1');
    expect(last()).toMatchObject({
      method: 'POST',
      path: '/questions/q1/favorite',
    });
    await favoriteService.removeFromFavorites('q1');
    expect(last()).toMatchObject({
      method: 'DELETE',
      path: '/questions/q1/favorite',
    });
    await favoriteService.isFavorite('q1');
    expect(last().path).toBe('/questions/q1/is-favorited');
    respond = () => ({ items: [], total: 0 });
    await favoriteService.getFavorites();
    expect(last().path).toBe('/questions/favorites/list');

    await questionCompletionService.markQuestionComplete('q1');
    expect(last()).toMatchObject({
      method: 'POST',
      path: '/questions/q1/complete',
    });
    await questionCompletionService.unmarkQuestionComplete('q1');
    await questionCompletionService.isQuestionCompleted('q1');
    await questionCompletionService.getCompletionStats();
    await questionCompletionService.getCompletionStatsByCategory();
    expect(last().path).toBe('/questions/completion/stats-by-category');

    await homeService.getHome();
    expect(last()).toMatchObject({ method: 'GET', path: '/home/' });

    await feedbackService.sendFeedback({
      subject: 'S',
      message: 'M',
      feedbackType: 'bug',
    });
    expect(last()).toMatchObject({
      method: 'POST',
      path: '/users/feedback',
      body: { subject: 'S', message: 'M', feedback_type: 'bug' },
    });
  });

  it('roadmapService', async () => {
    respond = () => [];
    await roadmapService.getAllRoadmaps();
    await roadmapService.getProfessions();
    await roadmapService.getRoadmapsByProfession('Dev eloper');
    expect(last().path).toBe('/roadmaps/profession/Dev%20eloper');
    respond = () => ({});
    await roadmapService.getRoadmapBySlug('py');
    expect(last().path).toBe('/roadmaps/py');
    await roadmapService.getRoadmapDetailBySlug('py');
    expect(last().path).toBe('/roadmaps/py/detail');
    await roadmapService.createRoadmap({ title: 'T', profession: 'P' });
    expect(last()).toMatchObject({ method: 'POST', path: '/roadmaps/' });
    await roadmapService.updateRoadmap('r1', { title: 'N' });
    expect(last()).toMatchObject({ method: 'PUT', path: '/roadmaps/r1' });
    await roadmapService.deleteRoadmap('r1');
    expect(last()).toMatchObject({ method: 'DELETE', path: '/roadmaps/r1' });
    await roadmapService.addRoadmapItem('r1', {
      question_ids: ['q'],
      order: 1,
    });
    expect(last()).toMatchObject({
      method: 'POST',
      path: '/roadmaps/r1/items',
    });
    await roadmapService.updateRoadmapItem('i1', { title: 'T' });
    expect(last()).toMatchObject({ method: 'PUT', path: '/roadmaps/items/i1' });
    await roadmapService.deleteRoadmapItem('i1');
    expect(last()).toMatchObject({
      method: 'DELETE',
      path: '/roadmaps/items/i1',
    });
  });
});

describe('answerService normalization', () => {
  const answer = (content: unknown) => ({
    id: 'a1',
    question_id: 'q1',
    content,
  });

  it('keeps already-normalized blocks as is', async () => {
    const blocks = [{ type: 'paragraph', data: { text: 'hello' } }];
    respond = () => [answer(blocks)];
    const result = await answerService.getAnswers('q1');
    expect(result[0].content).toEqual(blocks);
    expect(last().query).toMatchObject({ page_number: '1', limit: '10' });
  });

  it('converts the flat legacy format into data blocks', async () => {
    respond = () => [
      answer([
        { type: 'paragraph', content: 'plain text' },
        { type: 'heading', text: 'Title' },
        { type: 'code', content: 'print(1)', language: 'python' },
        { type: 'image', url: 'http://x/y.png', alt: 'pic' },
      ]),
    ];
    const [{ content }] = await answerService.getAnswers('q1');
    expect(content).toEqual([
      { type: 'paragraph', data: { text: 'plain text' } },
      { type: 'heading', data: { text: 'Title' } },
      { type: 'code', data: { code: 'print(1)', language: 'python' } },
      { type: 'image', data: { url: 'http://x/y.png', alt: 'pic' } },
    ]);
  });

  it('returns an empty list for non-array responses and bad content', async () => {
    respond = () => ({ detail: 'oops' });
    expect(await answerService.getAnswers('q1')).toEqual([]);
    respond = () => [answer(null)];
    expect((await answerService.getAnswers('q1'))[0].content).toEqual([]);
  });

  it('sends is_published filter and CRUD calls', async () => {
    respond = () => [];
    await answerService.getAnswers('q1', 2, 5, 'created_at', 'asc', false);
    expect(last().query).toMatchObject({
      is_published: 'false',
      page_number: '2',
    });
    respond = () => answer([]);
    await answerService.getAnswer('q1', 'a1');
    await answerService.createAnswer('q1', { content: [], is_published: true });
    expect(last()).toMatchObject({
      method: 'POST',
      path: '/questions/q1/answers/',
    });
    await answerService.updateAnswer('q1', 'a1', { content: [] });
    await answerService.deleteAnswer('q1', 'a1');
    expect(last()).toMatchObject({
      method: 'DELETE',
      path: '/questions/q1/answers/a1',
    });
  });
});

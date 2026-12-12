// The owner's list of learners (lib/server/learners.ts). Every method is for the owner only.
//   GET    → LearnersResponse
//   POST   {name, pin} → the new learner (their files are created from the templates at their first sign-in)
//   PATCH  {id, name?, pin?} → renamed and/or a new PIN (a new PIN signs that learner out everywhere)
//   DELETE {id} → off the list and signed out; the files stay on the server in learners/.removed-<id>-<time>
import type { NextRequest } from 'next/server';
import type { LearnerRequest, LearnerSummary, LearnersResponse } from '../../../lib/api-contract.ts';
import { MIN_PIN_LENGTH } from '../../../lib/server/env.ts';
import { assertOwner, assertSameApp, dropStorage, handle, json, readJson } from '../../../lib/server/http.ts';
import { MAX_LEARNERS, addLearner, listLearners, removeLearner, updateLearner } from '../../../lib/server/learners.ts';
import { log } from '../../../lib/server/log.ts';

export const dynamic = 'force-dynamic';

const list = async (): Promise<LearnersResponse> => ({
  learners: (await listLearners()).map(({ id, name, createdAt }) => ({ id, name, createdAt })),
  max: MAX_LEARNERS,
  minPinLength: MIN_PIN_LENGTH,
});

export function GET(req: NextRequest) {
  return handle(async () => {
    await assertOwner(req);
    return json<LearnersResponse>(await list());
  });
}

export function POST(req: NextRequest) {
  return handle(async () => {
    await assertOwner(req);
    assertSameApp(req);
    const body = await readJson<LearnerRequest>(req, 4096);
    const learner = await addLearner(body.name, body.pin);
    log('learner.add', { learner: learner.id });
    return json<LearnerSummary>(learner, 201);
  });
}

export function PATCH(req: NextRequest) {
  return handle(async () => {
    await assertOwner(req);
    assertSameApp(req);
    const body = await readJson<LearnerRequest>(req, 4096);
    const learner = await updateLearner(body.id, { name: body.name, pin: body.pin });
    log('learner.update', { learner: learner.id, name: body.name !== undefined, pin: body.pin !== undefined });
    return json<LearnerSummary>(learner);
  });
}

export function DELETE(req: NextRequest) {
  return handle(async () => {
    await assertOwner(req);
    assertSameApp(req);
    const body = await readJson<LearnerRequest>(req, 4096);
    const removed = await removeLearner(body.id);
    dropStorage(removed.id);
    log('learner.remove', { learner: removed.id, kept: removed.kept });
    return json<LearnersResponse>(await list());
  });
}

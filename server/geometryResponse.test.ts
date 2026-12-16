import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createGeometrySolution,
  GeometryResponseError,
  parseModelResponse,
  ProblemInputError,
  solveDeterministically,
} from './geometryResponse';
import { parseGeometrySolution } from '../src/utils/geometryResponse';

const provider = {
  name: 'gemini' as const,
  model: 'gemini-test',
  label: 'Gemini / gemini-test',
  providerDisplayName: 'Gemini',
  modelDisplayName: 'Gemini test',
  fallbackUsed: false,
  visionSupported: true,
};

describe('parseModelResponse', () => {
  it('parses JSON surrounded by Markdown and explanatory text', () => {
    assert.deepEqual(
      parseModelResponse('Here is the result:\n```json\n{"finalAnswer":"42"}\n```\n'),
      { finalAnswer: '42' },
    );
    assert.deepEqual(
      parseModelResponse('Result follows: {"finalAnswer":"42"} Thanks.'),
      { finalAnswer: '42' },
    );
  });

  it('preserves a non-JSON text answer without inventing proof steps', () => {
    assert.deepEqual(parseModelResponse('The angle is 40 degrees.'), {
      finalAnswer: 'The angle is 40 degrees.',
    });
  });

  it('identifies truncated JSON instead of treating it as an answer', () => {
    assert.throws(
      () => parseModelResponse('{"finalAnswer":"42"'),
      (error: unknown) => error instanceof GeometryResponseError && error.status === 502,
    );
  });

  it('rejects JSON arrays instead of rendering them as mathematical answers', () => {
    assert.throws(
      () => parseModelResponse('[]'),
      (error: unknown) => error instanceof GeometryResponseError && error.status === 502,
    );
  });
});

describe('createGeometrySolution', () => {
  it('accepts a valid answer when optional proof and diagram fields are absent', () => {
    const solution = createGeometrySolution(
      { finalAnswer: 'The area is 84 m² and the perimeter is 38 m.' },
      { textInput: 'Rectangle calculation' },
      provider,
      12,
    );
    assert.equal(solution.finalAnswer, 'The area is 84 m² and the perimeter is 38 m.');
    assert.deepEqual(solution.proofSteps, []);
    assert.deepEqual(solution.diagram, { points: [], segments: [] });
    assert.equal(solution.qed, false);
    assert.equal(solution.metrics.verificationStatus, 'AI_GENERATED');
  });

  it('drops an unusable proof as a whole but preserves the model answer', () => {
    const solution = createGeometrySolution(
      {
        finalAnswer: 'The midpoint theorem gives DE = BC/2.',
        proofSteps: [
          { stepNumber: 1, statement: 'D and E are midpoints.', reason: 'Given' },
          { statement: null, reason: 'Theorem application' },
        ],
        diagram: { points: [{ id: 'A', label: 'A', x: 'bad', y: 1 }], segments: 'invalid' },
      },
      { textInput: 'Prove the midpoint theorem.' },
      provider,
      12,
    );
    assert.equal(solution.finalAnswer, 'The midpoint theorem gives DE = BC/2.');
    assert.deepEqual(solution.proofSteps, []);
    assert.deepEqual(solution.diagram.points, []);
    assert.deepEqual(solution.diagram.segments, []);
  });

  it('keeps structured proof data unverified and retains valid diagram relationships', () => {
    const solution = createGeometrySolution(
      {
        finalAnswer: 'D is the midpoint of BC.',
        proofSteps: [{ statement: 'BD = DC', reason: 'Definition of midpoint' }],
        diagram: {
          points: [{ id: 'D', label: 'D', x: 2, y: 3 }],
          segments: [{ id: 'BD', p1: 'B', p2: 'D' }],
          relationships: { midpoints: [{ pointId: 'D', segmentP1: 'B', segmentP2: 'C' }, null] },
        },
        qed: true,
      },
      { textInput: 'D is midpoint of BC.' },
      provider,
      12,
    );
    assert.equal(solution.proofSteps[0].verified, false);
    assert.equal(solution.qed, false);
    assert.deepEqual(solution.diagram.relationships?.midpoints, [
      { pointId: 'D', segmentP1: 'B', segmentP2: 'C' },
    ]);
  });

  it('rejects a response with neither an answer nor complete proof steps', () => {
    assert.throws(
      () => createGeometrySolution({}, { textInput: 'Solve' }, provider, 12),
      (error: unknown) => error instanceof GeometryResponseError && error.status === 502,
    );
  });
});

describe('deterministic calculations', () => {
  it('computes rectangle area and perimeter with units without claiming a proof', () => {
    const solution = solveDeterministically(
      'Rectangle: length 12 m, width 7 m. Find area and perimeter.',
      1,
    );
    assert.ok(solution);
    assert.equal(solution.finalAnswer, 'Area = 84 m²; perimeter = 38 m.');
    assert.equal(solution.finalAnswerLatex, '\\text{Area} = 84\\,\\mathrm{m}^2,\\quad \\text{Perimeter} = 38\\,\\mathrm{m}');
    assert.deepEqual(solution.proofSteps, []);
    assert.equal(solution.qed, false);
    assert.equal(solution.metrics.source, 'deterministic');
    assert.equal(solution.metrics.verificationStatus, 'CALCULATED');
    assert.equal(parseGeometrySolution(solution).metrics.verificationStatus, 'CALCULATED');
  });

  it('evaluates basic arithmetic without dynamic code execution', () => {
    const solution = solveDeterministically('Calculate 4 × (3 + 2)', 1);
    assert.equal(solution?.finalAnswer, 'Result = 20');
    assert.equal(solveDeterministically('2 + 2', 1)?.finalAnswer, 'Result = 4');
  });

  it('rejects incomplete or inconsistent rectangle dimensions', () => {
    assert.throws(
      () => solveDeterministically('Rectangle length 12 m; find its area.', 1),
      (error: unknown) => error instanceof ProblemInputError && error.status === 400,
    );
    assert.throws(
      () => solveDeterministically('Rectangle length 12 m and width 7 cm.', 1),
      (error: unknown) => error instanceof ProblemInputError && error.status === 400,
    );
  });
});

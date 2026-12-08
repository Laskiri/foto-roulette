// Error responses shared by the photo endpoints.
import type { HttpErrorCode, HttpErrorResponse } from '@foto-roulette/shared';
import type { FastifyError, FastifyInstance, FastifyReply } from 'fastify';

export interface Failure {
  status: number;
  code: HttpErrorCode;
  message: string;
}

export const failure = (status: number, code: HttpErrorCode, message: string): Failure => ({
  status,
  code,
  message,
});

export const ROOM_NOT_FOUND = failure(404, 'room_not_found', 'No such room');
export const PHOTO_NOT_FOUND = failure(404, 'photo_not_found', 'No such photo');

export function sendFailure(reply: FastifyReply, { status, code, message }: Failure): FastifyReply {
  const body: HttpErrorResponse = { error: { code, message } };
  return reply.code(status).send(body);
}

/** Answers errors thrown inside `app` in the shape of `HttpErrorResponse`. */
export function useFailureErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler<FastifyError>((error, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status < 500) {
      return sendFailure(reply, failure(status, 'invalid_request', error.message));
    }
    request.log.error(error);
    return sendFailure(reply, failure(500, 'internal_error', 'Internal error'));
  });
}

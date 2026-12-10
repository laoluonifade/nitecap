import { ArgumentsHost, Catch, ExceptionFilter, NotFoundException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { sendError } from './http';
import { pathOf, unmatched } from './edge.middleware';

/**
 * Every error leaves as server.py's JSON shape. Nest raises NotFoundException only when no
 * route matched (application code never throws it), which maps to dispatch()'s fallback.
 */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    sendError(res, exception instanceof NotFoundException ? unmatched(req.method, pathOf(req)) : exception);
  }
}

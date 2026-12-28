import { Controller, Get, Param, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { readJson } from '../common/body';
import { header, RawRequest, send } from '../common/http';
import { Problem } from '../common/problem';
import { DbService } from '../db/db.service';
import { OrderStore, RANGES, Range, Status, STATUSES } from '../orders/order-store.service';
import {
  checkLoginAllowed, clearFailures, dummyVerify, issueSession, passwordVersion, readSession, recordFailure, verifyPassword,
} from './auth';

const REFERENCE = /^NC-[a-f0-9]{32}$/;

interface AdminRow { id: number; username: string; password_hash: string }

/** Private dashboard API. Everything except login needs `Authorization: Bearer <session>`. */
@Controller('api/admin')
export class AdminController {
  constructor(
    private readonly db: DbService,
    private readonly store: OrderStore,
  ) {}

  private async requireAdmin(req: Request): Promise<AdminRow> {
    const auth = header(req, 'authorization') ?? '';
    const session = auth.startsWith('Bearer ') ? readSession(auth.slice(7)) : null;
    if (!session) throw new Problem('Please sign in.', 401);
    const [admin] = await this.db.query<AdminRow>('SELECT id, username, password_hash FROM admins WHERE id = $1', [session.sub]);
    // a deleted admin or a changed password ends every session
    if (!admin || passwordVersion(admin.password_hash) !== session.pv) throw new Problem('Please sign in again.', 401);
    return admin;
  }

  @Post('login')
  async login(@Req() req: RawRequest, @Res() res: Response): Promise<void> {
    if (!this.db.enabled) throw new Problem('The order database is not set up yet.', 503);
    const body = readJson(req, false);
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase().slice(0, 80) : '';
    const password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';
    if (!username || !password) throw new Problem('Enter your username and password.');
    const ip = (header(req, 'x-forwarded-for') ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
    const key = `${ip}|${username}`;
    checkLoginAllowed(key);
    const [admin] = await this.db.query<AdminRow>('SELECT id, username, password_hash FROM admins WHERE username = $1', [username]);
    const ok = admin ? await verifyPassword(password, admin.password_hash) : (await dummyVerify(password), false);
    if (!admin || !ok) {
      recordFailure(key);
      throw new Problem('That username and password don’t match.', 401);
    }
    clearFailures(key);
    send(res, 200, { ...issueSession(admin), username: admin.username });
  }

  @Get('me')
  async me(@Req() req: Request, @Res() res: Response): Promise<void> {
    const admin = await this.requireAdmin(req);
    send(res, 200, { username: admin.username });
  }

  @Get('stats')
  async stats(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.requireAdmin(req);
    const range = query(req).get('range') ?? '30d';
    if (!(range in RANGES)) throw new Problem('Invalid range.');
    send(res, 200, await this.store.stats(range as Range));
  }

  @Get('orders')
  async orders(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.requireAdmin(req);
    const q = query(req);
    const status = q.get('status') ?? 'all';
    if (!['all', 'unpaid', ...STATUSES].includes(status)) throw new Problem('Invalid status.');
    const page = Number(q.get('page') ?? '1');
    if (!Number.isInteger(page) || page < 1 || page > 10000) throw new Problem('Invalid page.');
    const search = (q.get('q') ?? '').trim().slice(0, 100);
    send(res, 200, await this.store.list({ status: status as Status | 'all' | 'unpaid', q: search, page }));
  }

  @Get('orders/:reference')
  async order(@Req() req: Request, @Res() res: Response, @Param('reference') reference: string): Promise<void> {
    await this.requireAdmin(req);
    if (!REFERENCE.test(reference)) throw new Problem('Order not found.', 404);
    send(res, 200, await this.store.get(reference));
  }

  @Post('orders/:reference/status')
  async setStatus(@Req() req: RawRequest, @Res() res: Response, @Param('reference') reference: string): Promise<void> {
    await this.requireAdmin(req);
    if (!REFERENCE.test(reference)) throw new Problem('Order not found.', 404);
    const { status } = readJson(req, false);
    if (typeof status !== 'string' || !(STATUSES as readonly string[]).includes(status)) throw new Problem('Invalid status.');
    send(res, 200, await this.store.setStatus(reference, status as Status));
  }
}

const query = (req: Request) => new URL(req.originalUrl ?? req.url, 'http://local').searchParams;

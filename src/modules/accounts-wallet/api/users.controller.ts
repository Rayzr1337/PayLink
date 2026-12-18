import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { UserService } from '../application/user.service';
import { asRecord } from './request-body';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UserService) {}

  @Post('register')
  @HttpCode(201)
  async register(@Body() body: unknown) {
    return this.users.register(asRecord(body));
  }
}

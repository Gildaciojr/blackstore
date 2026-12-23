import { describe, beforeEach, expect, it } from '@jest/globals';
import { Test, TestingModule } from '@nestjs/testing';
import { CartController } from './cart.controller';
import { PrismaService } from '../prisma/prisma.service';
import { CartService } from './cart.service';

describe('CartController', () => {
  let controller: CartController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CartController],
      providers: [
        { provide: PrismaService, useValue: {} },
        {
          provide: CartService,
          useValue: {},
        },
      ],
    }).compile();

    controller = module.get<CartController>(CartController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});

import { Body, Controller, Get, Param, Patch, Put, UseGuards } from '@nestjs/common';
import { AdminJwtGuard } from '../admin/guards/admin-jwt.guard';
import { adminActor } from '../admin/admin-password-reset.controller';
import { CurrentCustomer } from '../auth/current-customer.decorator';
import { CustomerJwtGuard, type AuthenticatedCustomer } from '../auth/customer-jwt.guard';
import { RateLimiter } from '../security/rate-limiter';
import { ModerateReviewDto, SaveReviewDto } from './reviews.dto';
import { ReviewsService } from './reviews.service';

@Controller('reviews')
export class ReviewsController {
  constructor(
    private readonly reviews: ReviewsService,
    private readonly limiter: RateLimiter,
  ) {}

  @Get('product/:productId')
  listForProduct(@Param('productId') productId: string) {
    return this.reviews.listForProduct(productId);
  }

  @Get('mine')
  @UseGuards(CustomerJwtGuard)
  mine(@CurrentCustomer() customer: AuthenticatedCustomer) {
    return this.reviews.listForCustomer(customer.id);
  }

  @Put('product/:productId')
  @UseGuards(CustomerJwtGuard)
  save(
    @Param('productId') productId: string,
    @Body() body: SaveReviewDto,
    @CurrentCustomer() customer: AuthenticatedCustomer,
  ) {
    this.limiter.hit(`review:${customer.id}`, 30, 15 * 60 * 1000);
    return this.reviews.save(customer.id, productId, body);
  }
}

@Controller('admin/reviews')
@UseGuards(AdminJwtGuard)
export class AdminReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  list() {
    return this.reviews.listForModeration();
  }

  @Patch(':id')
  moderate(@Param('id') id: string, @Body() body: ModerateReviewDto) {
    return this.reviews.moderate(id, body, adminActor());
  }
}

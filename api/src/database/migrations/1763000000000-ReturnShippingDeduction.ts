import type { MigrationInterface, QueryRunner } from 'typeorm';

/** İadede müşteriye yansıtılan kargo ücreti (iade tutarından düşülür) */
export class ReturnShippingDeduction1763000000000 implements MigrationInterface {
  name = 'ReturnShippingDeduction1763000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "return_requests"
      ADD COLUMN IF NOT EXISTS "shipping_deduction" numeric(12,2) NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "return_requests"
      DROP COLUMN IF EXISTS "shipping_deduction"
    `);
  }
}

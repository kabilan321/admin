import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261129064952 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "customization_request" add column if not exists "lining" text null;`);
    this.addSql(`alter table if exists "customization_request" alter column "sleeve" type text using ("sleeve"::text);`);
    this.addSql(`alter table if exists "customization_request" alter column "sleeve" drop not null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "customization_request" drop column if exists "lining";`);

    this.addSql(`alter table if exists "customization_request" alter column "sleeve" type text using ("sleeve"::text);`);
    this.addSql(`alter table if exists "customization_request" alter column "sleeve" set not null;`);
  }

}

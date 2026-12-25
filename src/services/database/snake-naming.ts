import { DefaultNamingStrategy } from 'typeorm';

/** createdAt in the code is created_at in the database. */
export class SnakeNaming extends DefaultNamingStrategy {
  columnName(property: string, custom: string | undefined, prefixes: string[]) {
    return [...prefixes, custom ?? property].join('_').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
  }
}

import { BadRequestException } from '@nestjs/common';
import type { ClsService } from 'nestjs-cls';
import { CLS_PERSON, type ClsPerson } from '../identity/iam-access-policy';

/** The person asking. Jobs and API callbacks have no notifications. */
export function signedInPerson(cls: ClsService): ClsPerson {
  const person = cls.isActive() ? cls.get<ClsPerson>(CLS_PERSON) : undefined;
  if (!person) {
    throw new BadRequestException(
      'Notifications belong to a signed-in person.',
    );
  }
  return person;
}

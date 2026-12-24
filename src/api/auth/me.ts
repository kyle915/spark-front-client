import { getRequest } from 'relay-runtime';
import { executeAuthenticatedGraphQL } from '@api/relay/environment';
import { graphQLErrorMessage } from '@api/relay/guardrailErrors';
import { PROFILE_NOT_FOUND } from '@/store/authStore';
import { MeQuery } from '@api/queries/MeQuery';
import type { MeQuery as MeQueryType } from '@api/queries/__generated__/MeQuery.graphql';

type MeResponse = MeQueryType['response'];
export type MeUser = MeResponse['me'];

/**
 * Who is signed in. Asked outside Relay on purpose: Relay hands a question that
 * is still open to whoever asks it next, and signing in would then wait for the
 * answer about the person who just left.
 */
export async function fetchMe(): Promise<MeUser> {
    const { data, errors } = await executeAuthenticatedGraphQL<MeResponse>(
        getRequest(MeQuery).params.text ?? '',
        {},
        { operationName: 'MeQuery' },
    );

    // No answer at all says nothing about the person, so it is not "not found".
    if (!data) {
        throw new Error(graphQLErrorMessage(errors, 'Could not load your profile. Please try again.'));
    }
    if (!data.me) {
        throw new Error(PROFILE_NOT_FOUND);
    }

    return data.me;
}

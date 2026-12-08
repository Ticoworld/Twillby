import {api} from './api.js';
export type CommunityTask = {
  id:string; title:string; description:string; reward_each:string; max_awards:number; approved_awards:number;
  state:string; closes_at:string|null; submission_count:string; my_submission_state:string|null;
  my_reward_state:string|null; my_reward_amount:string|null;
};
export type MemberReward = {id:string; title:string; amount_shannons:string; state:string; payout_attempt_id?:string; payout_attempt_state?:string};

export type Community = {id:string; name:string; role:string};
export type Programme = {id:string; name:string; status:string};
export type Offer = {
  id:string; title:string; brief:string; host:string; host_id:string;
  kind:'session'|'review'|'resource'; rate_shannons:string; unit_seconds:number;
  max_units:number; review_seconds:number; outcome_authority:string; state:string;
  requirements:string[]; available?:boolean; availabilityReason?:string;
};
export type Activity = {
  id:string; title:string; member_id:string; host_id:string; offer_id:string;
  state:string; funding:string; spent_shannons:string; created_at:string; idempotency_key:string;
};
export type Access = {offer_id:string; spending_limit:string; reserved:string; spent:string};
export type ProgrammeView = {
  programme:Programme; community:Community; offers:Offer[]; tasks:CommunityTask[]; activity:Activity[]; degraded?:boolean;
};
export type CommerceStatus = {personalFundingReady:boolean; maxFeeShannons:string};

export async function consumerData() {
  const [communities,status,access,connections] = await Promise.all([
    api<Community[]>('/communities'),
    api<CommerceStatus>('/commerce-status'),
    api<Access[]>('/commerce/sponsorships'),
    api<unknown[]>('/commerce/owner-connections'),
  ]);
  const programmeLists = await Promise.all(communities.map(async community => ({
    community, programmes:await api<Programme[]>('/communities/'+community.id+'/programmes'),
  })));
  const programmes = await Promise.all(programmeLists.flatMap(({community,programmes}) =>
    programmes.map(async programme => {
      // One unavailable programme must not blank the whole app; mark it so the UI can say so.
      let degraded = false;
      const soft = <T,>(request:Promise<T>) => request.catch(()=>{degraded = true; return [] as unknown as T;});
      const [offers,tasks,activity] = await Promise.all([
        soft(api<Offer[]>('/commerce/programmes/'+programme.id+'/offers')),
        soft(api<CommunityTask[]>('/programmes/'+programme.id+'/tasks')),
        soft(api<Activity[]>('/commerce/programmes/'+programme.id+'/activity')),
      ]);
      return {community,programme,offers,tasks,activity,degraded};
    }),
  ));
  return {communities,programmes,status,access,personalReady:status.personalFundingReady&&connections.length>0};
}
export type ConsumerData = Awaited<ReturnType<typeof consumerData>>;

export const kinds = {session:'Live session',review:'Review',resource:'Digital resource',task:'Earn a reward'};
export function sponsorship(access:Access[],offer:Offer,fee:string) {
  return access.some(grant => grant.offer_id===offer.id &&
    BigInt(grant.spending_limit)-BigInt(grant.spent)-BigInt(grant.reserved)>=BigInt(offer.rate_shannons)+BigInt(fee));
}
export function activityStatus(state:string) {
  return ({authorized:'Ready to start',active:'In progress',stopping:'Checking committed payments',finished:'Finished',failed:'Payment not completed'} as Record<string,string>)[state]??'Status unavailable';
}

import {api} from './api.js';
export type CommunityTask = {
  id:string; title:string; description:string; reward_each:string; max_awards:number; approved_awards:number;
  state:string; closes_at:string|null; submission_count:string; my_submission_state:string|null;
  my_reward_state:string|null; my_reward_amount:string|null;
};
export type MemberReward = {id:string; title:string; amount_shannons:string; state:string; payout_attempt_id?:string; payout_attempt_state?:string};

export type Community = {id:string; name:string; role:string};
export type Programme = {id:string; name:string; status:string; settlementAssetId?:string};
export type Offer = {
  id:string; title:string; brief:string; host:string; host_id:string;
  kind:'session'|'review'|'resource'; rate_shannons:string; rateUnits?:string; settlementAssetId?:string; unit_seconds:number;
  max_units:number; review_seconds:number; outcome_authority:string; state:string;
  requirements:string[]; available?:boolean; availabilityReason?:string; host_presence?:'online'|'busy'|'away'; provider_availability?:{availability:'reachable'|'unavailable'|'disabled'; public_media_ready:boolean|null; checked_at:string|null};
};
export type Activity = {
  id:string; title:string; member_id:string; host_id:string; offer_id:string;
  state:string; funding:string; spent_shannons:string; created_at:string; idempotency_key:string;
};
export type Access = {offer_id:string; spending_limit:string; reserved:string; spent:string};
/** Canonical customer-activation contract (GET /commerce/programmes/:id/activation). Money is decimal-string shannons. */
export type ActivationOffer = {offer_id:string; spending_limit:string; reserved:string; spent:string; revoked_at:string|null; eligible:boolean};
export type ActivationAllowance = {id:string; member_id:string; member_display_name?:string|null; spending_limit:string; reserved:string; spent:string; expires_at:string; revoked_at:string|null; remaining:string; offers:ActivationOffer[]; return_url?:string|null};
export type ActivationInvitation = {id:string; expires_at:string; used_by:string|null; spending_limit:string; allowance_expires_at:string; recipient_id:string|null; revoked_at:string|null};
export type SponsorIntegration = {id:string; name:string; expires_at:string; revoked_at:string|null; return_url:string|null};
export type Activation = {settlementAssetId?:string; milestone:{id:string; definition:string}|null; allowances:ActivationAllowance[]; invitations?:ActivationInvitation[]; integrations?:SponsorIntegration[]};
export type ProgrammeView = {
  programme:Programme; community:Community; offers:Offer[]; tasks:CommunityTask[]; activity:Activity[]; degraded?:boolean;
};
export type CommerceStatus = {personalFundingReady:boolean; maxFeeShannons:string};

export async function consumerData() {
  // One request instead of a waterfall of 4 + 4 per campaign. If it is missing or fails, fall back to the original reads,
  // which report their own errors (including signed-out).
  const overview = await api<any>('/consumer-overview').catch(() => null);
  if (overview) {
    const activation:Record<string,Activation> = {};
    const programmes:ProgrammeView[] = overview.programmes.map(({activation:read,...view}:any) => { if (read) activation[view.programme.id] = read; return view; });
    return {communities:overview.communities as Community[],programmes,status:overview.status as CommerceStatus,access:overview.access as Access[],activation,
      personalReady:overview.status.personalFundingReady&&overview.connections.length>0};
  }
  return separateReads();
}
async function separateReads() {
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
  // The shared allowance is canonical: read it per programme where this person holds a grant, never sum per-service grants.
  // Read for every published programme (not only where a grant is still active) so a withdrawn or expired allowance stays visible.
  const activation:Record<string,Activation> = {};
  await Promise.all(programmes.filter(v=>v.programme.status==='published').map(async v=>{
    try { activation[v.programme.id] = await api<Activation>('/commerce/programmes/'+v.programme.id+'/activation'); } catch { /* falls back to per-service grants */ }
  }));
  return {communities,programmes,status,access,activation,personalReady:status.personalFundingReady&&connections.length>0};
}
export type ConsumerData = Awaited<ReturnType<typeof consumerData>>;

export async function businessCampaignData(): Promise<ConsumerData> {
  const rows = await api<(Omit<Programme,'id'> & {id:string|null; community_id:string; community_name:string})[]>('/commerce/business/campaigns').catch(error => {
    if (error.status !== 404) throw error;
    return null;
  });
  if (!rows) return consumerData();
  const communities = new Map<string, Community>();
  const programmes: ConsumerData['programmes'] = [];
  for (const {community_id, community_name, id, ...details} of rows) {
    const community = {id:community_id, name:community_name, role:'organizer'};
    communities.set(community_id,community);
    if (id) programmes.push({community,programme:{id,...details},offers:[],tasks:[],activity:[],degraded:false});
  }
  return {communities:[...communities.values()],programmes,status:{personalFundingReady:false,maxFeeShannons:'0'},access:[],activation:{},personalReady:false};
}

export const kinds = {session:'Live session',review:'Review',resource:'Digital resource',task:'Earn a reward'};
export function sponsorship(access:Access[],offer:Offer,fee:string) {
  return access.some(grant => grant.offer_id===offer.id &&
    BigInt(grant.spending_limit)-BigInt(grant.spent)-BigInt(grant.reserved)>=BigInt(offer.rate_shannons)+BigInt(fee));
}
export function activityStatus(state:string) {
  return ({authorized:'Ready to start',active:'In progress',stopping:'Checking committed payments',finished:'Finished',failed:'Payment not completed'} as Record<string,string>)[state]??'Status unavailable';
}

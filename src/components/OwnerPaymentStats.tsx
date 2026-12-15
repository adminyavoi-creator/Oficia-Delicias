import React from 'react';
import { PaymentDashboard } from './PaymentDashboard';
export function OwnerPaymentStats({ownerId}:{ownerId:string}) { return <PaymentDashboard ownerId={ownerId}/>; }

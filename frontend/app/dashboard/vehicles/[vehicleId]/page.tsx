import VehicleDetailsClient from './VehicleDetailsClient';

type VehicleDetailsPageProps = {
  params: {
    vehicleId?: string;
  };
};

export default function VehicleDetailsPage({ params }: VehicleDetailsPageProps) {
  return <VehicleDetailsClient vehicleId={params?.vehicleId || ''} />;
}

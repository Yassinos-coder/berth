export interface ProxyHostDto {
  id: string;
  domain: string;
  path: string;
  serviceId: string;
  serviceName: string;
  targetPort: number;
  ssl: boolean;
  forceHttps: boolean;
  requestHeaderNames: string[];
  createdAt: string;
}

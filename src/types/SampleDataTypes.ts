
export interface SampleResponse {
  Id: string;
  Sample_Id: string;
  SampleCode: string;
  SampleCollectionDate: string;
  DateTime: string;
  Status: number;
  Data: SampleParameter[];
  HeaderData: SampleHeaderData[];
}

export interface SampleParameter {
  Param: string;
  Tag: string;
  Sap: string | null;
  Uom: string;
  Min: number | null;
  Max: number | null;
  Source: string;
  Seq: number;
  Precision: number;
  DataType: string;
  Attributes: string[];
  ReportAttributes: string[];
  PublishedBy: string;
  PublishedOn: string;
  Value: number | string | null;
}

export interface SampleHeaderData {
  Param: string;
  Tag: string;
  Value: number | string | null;
  Uom?: string | null;
  [key: string]: unknown;
}


export interface SubSbuDataTypes {
    SampleId: string;
    SampleName: string;
    DisplayName: string;
}
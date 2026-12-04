/** 城市边界数据只在这两个地方用到类型，单独放一个无运行时代码的模块，方便数据加载与算法解耦 */
export interface CityPolygonData {
  code: string;
  province: string;
  name: string;
  center: [number, number];
  bbox: [number, number, number, number];
  polygons: [number, number][][];
}

export interface CityGeoFile {
  source: string;
  generatedAt: string;
  cities: CityPolygonData[];
}

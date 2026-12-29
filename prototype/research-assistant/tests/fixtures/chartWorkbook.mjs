import Excel from 'exceljs'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

// ExcelJS does not write drawings for charts. Create a minimal OOXML scatter
// chart over hidden columns, with real ranges and no chart-point cache.
export async function chartWorkbook({ visibleEnd = false } = {}) {
  const book = new Excel.Workbook()
  book.addWorksheet('封面').getCell('A1').value = '图表测试'
  const sheet = book.addWorksheet('数据')
  sheet.mergeCells('A1:D1')
  const title = sheet.getCell('A1')
  title.value = '格式核对'
  title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D517B' } }
  title.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  for (let i = 15; i <= 22; i++) {
    sheet.getColumn(i).width = 12
    sheet.getColumn(i).hidden = !(visibleEnd && i === 22)
  }
  for (const [i, value] of [47.2, 98.1, 32.3].entries()) {
    sheet.getCell('P' + (i + 1)).value = i + 1
    sheet.getCell('Q' + (i + 1)).value = value
  }
  sheet.getCell('W70').value = '行末'
  const zip = unzipSync(new Uint8Array(await book.xlsx.writeBuffer()))
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const draw = 'http://schemas.openxmlformats.org/drawingml/2006/'
  function rel(path, type, target) {
    zip[path] = strToU8(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' +
        office +
        '/' +
        type +
        '" Target="' +
        target +
        '"/></Relationships>',
    )
  }
  function add(path, tag, xml) {
    zip[path] = strToU8(strFromU8(zip[path]).replace('</' + tag + '>', xml + '</' + tag + '>'))
  }
  add(
    '[Content_Types].xml',
    'Types',
    '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/><Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>',
  )
  add('xl/worksheets/sheet2.xml', 'worksheet', '<drawing xmlns:r="' + office + '" r:id="rId1"/>')
  rel('xl/worksheets/_rels/sheet2.xml.rels', 'drawing', '../drawings/drawing1.xml')
  rel('xl/drawings/_rels/drawing1.xml.rels', 'chart', '../charts/chart1.xml')
  const offset = visibleEnd ? 95250 : 0 // 10 pixels into the first visible column
  zip['xl/drawings/drawing1.xml'] = strToU8(
    [
      '<xdr:wsDr xmlns:xdr="' + draw + 'spreadsheetDrawing" xmlns:a="' + draw + 'main"><xdr:twoCellAnchor>',
      '<xdr:from><xdr:col>14</xdr:col><xdr:colOff>' +
        offset +
        '</xdr:colOff><xdr:row>37</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>',
      '<xdr:to><xdr:col>21</xdr:col><xdr:colOff>' +
        offset +
        '</xdr:colOff><xdr:row>55</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>',
      '<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="散点图"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>',
      '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="' +
        draw +
        'chart">',
      '<c:chart xmlns:c="' +
        draw +
        'chart" xmlns:r="' +
        office +
        '" r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame>',
      '<xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>',
    ].join(''),
  )
  zip['xl/charts/chart1.xml'] = strToU8(
    [
      '<c:chartSpace xmlns:c="' + draw + 'chart" xmlns:a="' + draw + 'main"><c:chart><c:plotArea><c:layout/>',
      '<c:scatterChart><c:scatterStyle val="marker"/><c:ser><c:idx val="0"/><c:order val="0"/><c:marker><c:symbol val="circle"/></c:marker>',
      '<c:dLbls><c:dLblPos val="t"/><c:showVal val="1"/></c:dLbls>',
      '<c:xVal><c:numRef><c:f>数据!$P$1:$P$3</c:f></c:numRef></c:xVal>',
      '<c:yVal><c:numRef><c:f>数据!$Q$1:$Q$3</c:f></c:numRef></c:yVal>',
      '</c:ser><c:axId val="1"/><c:axId val="2"/></c:scatterChart>',
      '<c:valAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="b"/><c:crossAx val="2"/></c:valAx>',
      '<c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="l"/><c:crossAx val="1"/></c:valAx>',
      '</c:plotArea><c:plotVisOnly val="1"/></c:chart></c:chartSpace>',
    ].join(''),
  )
  return Buffer.from(zipSync(zip))
}

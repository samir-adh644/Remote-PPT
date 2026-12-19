const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const TINY_GREEN_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAADklEQVQI12Ng+M9ADwMABYcBAcX+P6gAAAAASUVORK5CYII=';

async function createSamplePptx(outPath) {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  <Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
  <Override PartName="/ppt/slides/slide2.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
  <Override PartName="/ppt/slides/slide3.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
  <Override PartName="/ppt/notesSlides/notesSlide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
  );

  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldIdLst>
    <p:sldId id="256" r:id="rId1"/>
    <p:sldId id="257" r:id="rId2"/>
    <p:sldId id="258" r:id="rId3"/>
  </p:sldIdLst>
  <p:sldSz cx="9144000" cy="5143500"/>
</p:presentation>`
  );

  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide3.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
</Relationships>`
  );

  zip.file(
    'ppt/theme/theme1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="GreenLeaf">
  <a:themeElements>
    <a:clrScheme name="GreenLeaf">
      <a:dk1><a:srgbClr val="14532D"/></a:dk1>
      <a:lt1><a:srgbClr val="F0FDF4"/></a:lt1>
      <a:dk2><a:srgbClr val="166534"/></a:dk2>
      <a:lt2><a:srgbClr val="DCFCE7"/></a:lt2>
      <a:accent1><a:srgbClr val="16A34A"/></a:accent1>
      <a:accent2><a:srgbClr val="22C55E"/></a:accent2>
      <a:accent3><a:srgbClr val="4ADE80"/></a:accent3>
      <a:accent4><a:srgbClr val="86EFAC"/></a:accent4>
      <a:accent5><a:srgbClr val="15803D"/></a:accent5>
      <a:accent6><a:srgbClr val="10B981"/></a:accent6>
      <a:hlink><a:srgbClr val="0284C7"/></a:hlink>
      <a:folHlink><a:srgbClr val="6366F1"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="Modern">
      <a:majorFont><a:latin typeface="Segoe UI"/></a:majorFont>
      <a:minorFont><a:latin typeface="Segoe UI"/></a:minorFont>
    </a:fontScheme>
  </a:themeElements>
</a:theme>`
  );

  zip.file('ppt/media/image1.png', Buffer.from(TINY_GREEN_PNG_BASE64, 'base64'));

  zip.file(
    'ppt/slides/slide1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg>
      <p:bgPr>
        <a:gradFill>
          <a:gsLst>
            <a:gs pos="0"><a:srgbClr val="ECFDF5"/></a:gs>
            <a:gs pos="100000"><a:srgbClr val="BBF7D0"/></a:gs>
          </a:gsLst>
          <a:lin ang="2700000"/>
        </a:gradFill>
      </p:bgPr>
    </p:bg>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr><p:ph type="ctrTitle"/></p:nvPr></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="685800" y="1371600"/><a:ext cx="7772400" cy="1143000"/></a:xfrm>
          <a:prstGeom prst="roundRect"/>
          <a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>
          <a:ln w="19050"><a:solidFill><a:srgbClr val="22C55E"/></a:solidFill></a:ln>
        </p:spPr>
        <p:txBody>
          <a:bodyPr anchor="ctr"/>
          <a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="4000" b="1"><a:solidFill><a:schemeClr val="dk1"/></a:solidFill></a:rPr><a:t>RemotePPT Live Demo</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Subtitle"/><p:cNvSpPr/><p:nvPr><p:ph type="subTitle"/></p:nvPr></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="1143000" y="2857500"/><a:ext cx="6858000" cy="914400"/></a:xfrm></p:spPr>
        <p:txBody>
          <a:bodyPr anchor="t"/>
          <a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="2200"><a:solidFill><a:schemeClr val="dk2"/></a:solidFill></a:rPr><a:t>Slide 1 — Same-Network Host &amp; Controller</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
      <p:pic>
        <p:nvPicPr><p:cNvPr id="4" name="Logo"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rId2"/></p:blipFill>
        <p:spPr><a:xfrm><a:off x="4267200" y="3950000"/><a:ext cx="609600" cy="609600"/></a:xfrm></p:spPr>
      </p:pic>
    </p:spTree>
  </p:cSld>
</p:sld>`
  );

  zip.file(
    'ppt/slides/_rels/slide1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/>
</Relationships>`
  );

  zip.file(
    'ppt/notesSlides/notesSlide1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:cNvSpPr/><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr>
        <p:txBody><a:bodyPr/><a:p><a:r><a:t>Welcome everyone! Tap Next on your phone controller to advance to Slide 2.</a:t></a:r></a:p></p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:notes>`
  );

  zip.file(
    'ppt/slides/slide2.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="F8FAFC"/></a:solidFill></p:bgPr></p:bg>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="571500" y="342900"/><a:ext cx="8001000" cy="685800"/></a:xfrm></p:spPr>
        <p:txBody><a:bodyPr anchor="ctr"/><a:p><a:r><a:rPr sz="2800" b="1"><a:solidFill><a:srgbClr val="14532D"/></a:solidFill></a:rPr><a:t>Key Features &amp; Capabilities</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Bullets"/><p:cNvSpPr/><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="571500" y="1200000"/><a:ext cx="8001000" cy="3200000"/></a:xfrm>
          <a:prstGeom prst="roundRect"/>
          <a:solidFill><a:srgbClr val="F0FDF4"/></a:solidFill>
          <a:ln w="12700"><a:solidFill><a:srgbClr val="86EFAC"/></a:solidFill></a:ln>
        </p:spPr>
        <p:txBody>
          <a:bodyPr anchor="t" lIns="182880" tIns="182880"/>
          <a:p><a:pPr><a:buChar char="•"/></a:pPr><a:r><a:rPr sz="2000"><a:solidFill><a:srgbClr val="166534"/></a:solidFill></a:rPr><a:t>Open .pptx, .pdf, and .docs files in Host Mode</a:t></a:r></a:p>
          <a:p><a:pPr><a:buChar char="•"/></a:pPr><a:r><a:rPr sz="2000"><a:solidFill><a:srgbClr val="166534"/></a:solidFill></a:rPr><a:t>Instant Next / Previous sync over local Wi-Fi</a:t></a:r></a:p>
          <a:p><a:pPr><a:buChar char="•"/></a:pPr><a:r><a:rPr sz="2000"><a:solidFill><a:srgbClr val="166534"/></a:solidFill></a:rPr><a:t>Speaker notes, laser pointer, and blackout screen</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`
  );

  zip.file(
    'ppt/slides/slide3.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="ECFDF5"/></a:solidFill></p:bgPr></p:bg>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="571500" y="342900"/><a:ext cx="8001000" cy="685800"/></a:xfrm></p:spPr>
        <p:txBody><a:bodyPr anchor="ctr"/><a:p><a:r><a:rPr sz="2800" b="1"><a:solidFill><a:srgbClr val="14532D"/></a:solidFill></a:rPr><a:t>Supported Formats Summary</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:graphicFrame>
        <p:nvGraphicFramePr><p:cNvPr id="3" name="Table"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>
        <p:xfrm><a:off x="914400" y="1371600"/><a:ext cx="7315200" cy="2400000"/></p:xfrm>
        <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">
          <a:tbl>
            <a:tr h="600000">
              <a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:rPr sz="1600" b="1"/><a:t>Format</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="BBF7D0"/></a:solidFill></a:tcPr></a:tc>
              <a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:rPr sz="1600" b="1"/><a:t>Remote Action</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="BBF7D0"/></a:solidFill></a:tcPr></a:tc>
            </a:tr>
            <a:tr h="600000">
              <a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:rPr sz="1500"/><a:t>.PPTX</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:tcPr></a:tc>
              <a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:rPr sz="1500"/><a:t>Next / Previous Slide + Notes</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:tcPr></a:tc>
            </a:tr>
            <a:tr h="600000">
              <a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:rPr sz="1500"/><a:t>.PDF &amp; .DOCS</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="F0FDF4"/></a:solidFill></a:tcPr></a:tc>
              <a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:rPr sz="1500"/><a:t>Next / Previous Page + Zoom</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="F0FDF4"/></a:solidFill></a:tcPr></a:tc>
            </a:tr>
          </a:tbl>
        </a:graphicData></a:graphic>
      </p:graphicFrame>
    </p:spTree>
  </p:cSld>
</p:sld>`
  );

  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  fs.writeFileSync(outPath, buf);
}

async function createSamplePdf(outPath) {
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);

  for (let i = 1; i <= 3; i++) {
    const page = doc.addPage([720, 450]);
    page.drawRectangle({
      x: 0,
      y: 0,
      width: 720,
      height: 450,
      color: rgb(0.95, 0.99, 0.96),
    });
    page.drawRectangle({
      x: 36,
      y: 36,
      width: 648,
      height: 378,
      borderColor: rgb(0.13, 0.77, 0.37),
      borderWidth: 2,
      color: rgb(1, 1, 1),
    });
    page.drawText(`RemotePPT PDF Sample - Page ${i}`, {
      x: 64,
      y: 340,
      size: 26,
      font: fontBold,
      color: rgb(0.08, 0.33, 0.18),
    });
    page.drawText(
      `This is page ${i} of 3 in the sample PDF document. Use Next and Previous on the Controller.`,
      {
        x: 64,
        y: 280,
        size: 14,
        font: fontRegular,
        color: rgb(0.15, 0.35, 0.22),
      }
    );
  }

  const pdfBytes = await doc.save();
  fs.writeFileSync(outPath, pdfBytes);
}

async function createSampleDocx(outPath) {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );

  const extraParagraphs = Array.from({ length: 18 }, (_, i) => {
    return `<w:p><w:r><w:t>Section ${i + 1}: RemotePPT keeps the Host reader and LAN Controller synchronized so you can turn document pages effortlessly over Wi-Fi.</w:t></w:r></w:p>`;
  }).join('\n');

  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>RemotePPT Document Reader Demo</w:t></w:r></w:p>
    <w:p><w:r><w:t>Welcome to the Word (.docx / .docs) viewer inside RemotePPT.</w:t></w:r></w:p>
    ${extraParagraphs}
  </w:body>
</w:document>`
  );

  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  fs.writeFileSync(outPath, buf);
}

async function generateAll() {
  const samplesDir = path.join(__dirname, '..', 'samples');
  fs.mkdirSync(samplesDir, { recursive: true });

  await createSamplePptx(path.join(samplesDir, 'demo-presentation.pptx'));
  await createSamplePdf(path.join(samplesDir, 'demo-document.pdf'));
  await createSampleDocx(path.join(samplesDir, 'demo-notes.docx'));
  fs.copyFileSync(
    path.join(samplesDir, 'demo-notes.docx'),
    path.join(samplesDir, 'demo-notes.docs')
  );

  console.log('Generated sample files in', samplesDir);
}

if (require.main === module) {
  generateAll().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { generateAll };

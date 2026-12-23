# Architecture decisions

1. [Serve the models with ONNX Runtime on CPU](0001-onnx-runtime-on-cpu.md)
2. [Use the smallest detector, YOLOv8n](0002-smallest-model.md)
3. [Keep photos in MongoDB, one photo and one thumbnail](0003-photos-in-mongodb.md)
4. [Demo visitors see sample records and their own](0004-demo-isolation.md)
5. [Inspect one photo at a time, with a bounded queue](0005-one-inspection-at-a-time.md)
6. [Host for free, and make the site work while the API sleeps](0006-free-hosting-and-stored-demo.md)
7. [Signed tokens with a version number](0007-stateless-tokens-with-version.md)
8. [Return boxes as fractions of the original photo](0008-boxes-on-the-original-photo.md)
9. [Check that a photo shows a rail before looking for damage](0009-check-for-a-rail-surface.md)
10. [Let people correct the model, and keep both answers](0010-people-correct-the-model.md)
11. [Every change says who made it, and keeps what was there](0011-every-change-is-in-the-history.md)
12. [Keep an unsaved inspection in memory, and read the photo in the browser](0012-unsaved-inspections-and-photo-data.md)

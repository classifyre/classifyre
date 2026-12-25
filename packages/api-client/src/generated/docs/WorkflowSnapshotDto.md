
# WorkflowSnapshotDto


## Properties

Name | Type
------------ | -------------
`name` | string
`description` | string
`cells` | [Array&lt;WorkflowCellDto&gt;](WorkflowCellDto.md)
`inputs` | [Array&lt;WorkflowInputDto&gt;](WorkflowInputDto.md)
`outputs` | [Array&lt;WorkflowOutputDto&gt;](WorkflowOutputDto.md)
`packages` | Array&lt;string&gt;
`variables` | object
`engineSourceId` | string
`storagePlaceId` | string
`secretNames` | Array&lt;string&gt;
`schedule` | [WorkflowSnapshotScheduleDto](WorkflowSnapshotScheduleDto.md)

## Example

```typescript
import type { WorkflowSnapshotDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "name": null,
  "description": null,
  "cells": null,
  "inputs": null,
  "outputs": null,
  "packages": null,
  "variables": null,
  "engineSourceId": null,
  "storagePlaceId": null,
  "secretNames": null,
  "schedule": null,
} satisfies WorkflowSnapshotDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as WorkflowSnapshotDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


